/* GitHub stores the public portfolio. Credentials stay in memory, never in the data. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PortfolioGitHub = api;
})(globalThis, function () {
  'use strict';
  const OWNER = 'luna-uyt';
  const REPOSITORY = 'minor-portfolio';
  const DATA_PATH = 'data/portfolio.json';
  const SITE_URL = 'https://luna-uyt.github.io/minor-portfolio/';

  class SyncError extends Error {
    constructor(message, code) { super(message); this.code = code; }
  }
  const decode = value => new TextDecoder().decode(Uint8Array.from(atob(value.replace(/\s/g, '')), c => c.charCodeAt(0)));
  const copy = value => JSON.parse(JSON.stringify(value));

  class Publisher {
    #token = '';
    constructor({ fetcher = globalThis.fetch.bind(globalThis), cryptoProvider = globalThis.crypto } = {}) {
      this.fetcher = fetcher;
      this.crypto = cryptoProvider;
      this.connected = false;
      this.publishing = false;
      this.baseSha = undefined;
    }

    async request(path, { method = 'GET', body, token = this.#token } = {}) {
      // Only fixed GitHub API paths receive the credential; redirects are rejected.
      if (!path.startsWith('/') || path.startsWith('//')) throw new SyncError('Ongeldig GitHub-adres.', 'address');
      let response;
      try {
        response = await this.fetcher(`https://api.github.com${path}`, {
          method, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(30000),
          headers: { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28',
            ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
          ...(body ? { body: JSON.stringify(body) } : {})
        });
      } catch { throw new SyncError('Geen verbinding met GitHub. Je concept is bewaard; probeer opnieuw.', 'network'); }
      if (response.status === 401) { this.disconnect(); throw new SyncError('Je toegangssleutel is ongeldig of verlopen. Koppel GitHub opnieuw.', 'auth'); }
      if (response.status === 403) throw new SyncError('GitHub weigert toegang. Controleer of je sleutel voor minor-portfolio bij Contents op Read and write staat. Bij veel verzoeken: probeer later opnieuw.', 'permission');
      if (response.status === 404) throw new SyncError('Niet gevonden op GitHub. Controleer of de sleutel toegang heeft tot minor-portfolio.', 'not-found');
      if (response.status === 409 || response.status === 422) throw new SyncError('De online versie is ondertussen gewijzigd. Haal de nieuwste versie op voordat je opnieuw publiceert. Je concept is behouden.', 'conflict');
      if (!response.ok) throw new SyncError('GitHub kon dit niet opslaan. Je concept is behouden; probeer later opnieuw.', 'github');
      return response.status === 204 ? null : response.json();
    }

    async remote() {
      const file = await this.request(`/repos/${OWNER}/${REPOSITORY}/contents/${DATA_PATH}?ref=main`);
      if (!file.content || file.encoding !== 'base64') throw new SyncError('De online projectlijst kon niet worden gelezen.', 'data');
      let document;
      try { document = JSON.parse(decode(file.content)); }
      catch { throw new SyncError('De online projectlijst is beschadigd. Je lokale concept is behouden.', 'data'); }
      if (!Array.isArray(document.projects)) throw new SyncError('De online projectlijst is ongeldig.', 'data');
      return { sha: file.sha, document };
    }

    async connect(token) {
      this.disconnect();
      if (typeof token !== 'string' || !/^[A-Za-z0-9_]{20,}$/.test(token.trim())) throw new SyncError('Plak je persoonlijke GitHub-toegangssleutel, niet je wachtwoord.', 'auth');
      const candidate = token.trim();
      const user = await this.request('/user', { token: candidate });
      if (user.login.toLowerCase() !== OWNER) throw new SyncError('Alleen het GitHub-account luna-uyt kan dit portfolio publiceren.', 'owner');
      const repo = await this.request(`/repos/${OWNER}/${REPOSITORY}`, { token: candidate });
      if (!repo.permissions?.push) throw new SyncError('Dit account heeft geen schrijfrechten voor het portfolio.', 'permission');
      this.#token = candidate;
      try {
        const remote = await this.remote();
        this.connected = true;
        this.baseSha = remote.sha;
        return { login: user.login, ...remote };
      } catch (error) { this.disconnect(); throw error; }
    }

    disconnect() { this.#token = ''; this.connected = false; this.baseSha = undefined; }

    async publish(projects, { onProgress = () => {} } = {}) {
      if (!this.connected || !this.#token) throw new SyncError('Koppel eerst je GitHub-account.', 'auth');
      if (this.publishing) throw new SyncError('Er wordt al gepubliceerd. Wacht tot dit klaar is.', 'busy');
      if (!Array.isArray(projects) || projects.length > 200) throw new SyncError('De projectlijst is ongeldig.', 'data');
      this.publishing = true;
      try {
        onProgress('De nieuwste online versie controleren…');
        const ref = await this.request(`/repos/${OWNER}/${REPOSITORY}/git/ref/heads/main`);
        const head = await this.request(`/repos/${OWNER}/${REPOSITORY}/git/commits/${ref.object.sha}`);
        const tree = await this.request(`/repos/${OWNER}/${REPOSITORY}/git/trees/${head.tree.sha}?recursive=1`);
        if (tree.truncated) throw new SyncError('De online bestandslijst is te groot om veilig bij te werken.', 'data');
        const previous = tree.tree.find(entry => entry.path === DATA_PATH);
        if (!previous || previous.sha !== this.baseSha) throw new SyncError('Je portfolio is op een ander tabblad of apparaat gewijzigd. Haal de nieuwste versie op. Je concept wordt niet overschreven.', 'conflict');

        const document = { version: 2, updatedAt: new Date().toISOString(), projects: copy(projects) };
        const existing = new Set(tree.tree.map(entry => entry.path));
        const uploaded = new Map();
        const entries = [];
        const upload = async value => {
          if (!value || !value.startsWith('data:')) return value;
          const match = /^data:image\/(jpeg|png|webp|gif);base64,([A-Za-z0-9+/=]+)$/.exec(value);
          if (!match) throw new SyncError('Een afbeelding heeft een ongeldig formaat. Kies een JPG, PNG of WebP.', 'image');
          const bytes = Uint8Array.from(atob(match[2]), c => c.charCodeAt(0));
          if (bytes.length > 8 * 1024 * 1024) throw new SyncError('Een afbeelding is groter dan 8 MB. Kies een kleinere foto.', 'image');
          const digest = await this.crypto.subtle.digest('SHA-256', bytes);
          const hash = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
          const path = `assets/uploads/${hash}.${match[1] === 'jpeg' ? 'jpg' : match[1]}`;
          if (!existing.has(path) && !uploaded.has(path)) {
            onProgress(`Foto ${uploaded.size + 1} opslaan…`);
            const blob = await this.request(`/repos/${OWNER}/${REPOSITORY}/git/blobs`, { method: 'POST', body: { content: match[2], encoding: 'base64' } });
            entries.push({ path, mode: '100644', type: 'blob', sha: blob.sha });
            uploaded.set(path, blob.sha);
          }
          return path;
        };
        for (const project of document.projects) {
          project.image = await upload(project.image);
          for (const photo of project.photos || []) photo.src = await upload(photo.src);
        }
        const content = `${JSON.stringify(document, null, 2)}\n`;
        if (new TextEncoder().encode(content).length > 900000) throw new SyncError('De projectteksten zijn te groot om te publiceren. Kort ze in en probeer opnieuw.', 'data');
        onProgress('Projecten en foto’s samen publiceren…');
        const dataBlob = await this.request(`/repos/${OWNER}/${REPOSITORY}/git/blobs`, { method: 'POST', body: { content, encoding: 'utf-8' } });
        entries.push({ path: DATA_PATH, mode: '100644', type: 'blob', sha: dataBlob.sha });
        const nextTree = await this.request(`/repos/${OWNER}/${REPOSITORY}/git/trees`, { method: 'POST', body: { base_tree: head.tree.sha, tree: entries } });
        const commit = await this.request(`/repos/${OWNER}/${REPOSITORY}/git/commits`, { method: 'POST', body: { message: 'Werk portfolio online bij', tree: nextTree.sha, parents: [ref.object.sha] } });
        // Never force an update: concurrent edits must not be overwritten.
        await this.request(`/repos/${OWNER}/${REPOSITORY}/git/refs/heads/main`, { method: 'PATCH', body: { sha: commit.sha, force: false } });
        this.baseSha = dataBlob.sha;
        return { commitSha: commit.sha, dataSha: dataBlob.sha, document, url: SITE_URL };
      } finally { this.publishing = false; }
    }
  }
  return { Publisher, SyncError, DATA_PATH, SITE_URL, OWNER, REPOSITORY };
});
