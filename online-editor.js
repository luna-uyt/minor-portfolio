/* Connect the existing visual editor to GitHub without storing a credential. */
(() => {
  'use strict';
  const { Publisher } = window.PortfolioGitHub;
  const publisher = new Publisher();
  const authDialog = document.querySelector('#github-dialog');
  const authForm = document.querySelector('#github-form');
  const tokenInput = document.querySelector('#github-token');
  const authError = document.querySelector('#github-error');
  const publishButton = document.querySelector('#publish-portfolio');
  const accountLabel = document.querySelector('#github-account');
  const restoreButton = document.querySelector('#restore-draft');
  let published = clone(projects);
  let localDraft = readDraft();
  let dirty = false;
  let revision = 0;
  let working = false;
  let localMode = false;
  let publicationWatcher = null;
  let lastPublication = null;
  let connecting = false;
  let booting = true;
  window.portfolioOnline = { get baseSha() { return publisher.baseSha; } };

  function readDraft() {
    try { const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null'); return saved?.projects ? { ...saved, projects: normalize(saved.projects) } : null; }
    catch { return null; }
  }
  const same = (a, b) => JSON.stringify(normalize(a)) === JSON.stringify(normalize(b));
  function updateButtons() {
    publishButton.disabled = working || booting || (!dirty && publisher.connected);
    publishButton.textContent = working ? 'Bezig met opslaan…' : 'Opslaan en publiceren';
    document.querySelector('#connect-github').hidden = publisher.connected;
    document.querySelector('#disconnect-github').hidden = !publisher.connected;
    document.querySelector('#disconnect-github').disabled = working;
    document.querySelector('#connect-github').disabled = working;
    document.querySelector('#refresh-published').disabled = working || connecting;
    restoreButton.hidden = !localDraft || same(localDraft.projects, projects);
    restoreButton.disabled = working;
    accountLabel.hidden = !publisher.connected;
    document.querySelector('#toggle-edit').disabled = booting || working;
    document.body.classList.toggle('saving-online', working);
  }
  function saveCleanDraft() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 2, projects, baseSha: publisher.baseSha ?? null, dirty, savedAt: new Date().toISOString() })); localDraft = readDraft(); }
    catch { /* Publication has already succeeded. A local quota error must not misreport it. */ }
  }
  function setWorking(value) { working = value; updateButtons(); }
  function showAuth() {
    authError.textContent = '';
    authDialog.showModal(); document.body.classList.add('dialog-open');
    tokenInput.focus();
  }
  function closeAuth() { authDialog.close(); }
  authDialog.addEventListener('close', () => { tokenInput.value = ''; syncBody(); });
  document.querySelector('#close-github').addEventListener('click', closeAuth);

  // Prevent a visitor from unintentionally opening a previously saved owner draft.
  document.addEventListener('click', event => {
    if (event.target.closest('#toggle-edit') && !editing && !publisher.connected && !localMode) {
      event.preventDefault(); event.stopImmediatePropagation(); showAuth();
    }
    if (working && event.target.closest('[data-edit],[data-move],#add-project,#restore-draft,#import-data')) {
      event.preventDefault(); event.stopImmediatePropagation();
    }
  }, true);
  timeline.addEventListener('pointerdown', event => {
    if (working && event.target.closest('.drag-handle')) { event.preventDefault(); event.stopImmediatePropagation(); }
  }, true);

  document.addEventListener('portfolio:rendered', updateButtons);
  document.addEventListener('portfolio:changed', () => { dirty = true; revision++; localDraft = readDraft(); updateButtons(); });
  document.querySelector('#connect-github').addEventListener('click', showAuth);
  document.querySelector('#edit-locally').addEventListener('click', () => {
    localMode = true;
    if (localDraft) { projects = normalize(localDraft.projects); dirty = !same(projects, published); }
    editing = true; closeAuth(); render();
    status.textContent = 'Je bewerkt een lokaal concept. Koppel GitHub om je wijzigingen te publiceren.';
  });

  authForm.addEventListener('submit', async event => {
    event.preventDefault();
    if (connecting) return;
    connecting = true;
    document.querySelector('#submit-github').disabled = true;
    authError.textContent = 'GitHub-account controleren…';
    const candidate = tokenInput.value;
    tokenInput.value = '';
    try {
      const result = await publisher.connect(candidate);
      if (!authDialog.open) { publisher.disconnect(); return; }
      const remote = normalize(result.document.projects);
      // Don't lose a local working copy when connecting halfway through editing.
      const keepCurrent = dirty;
      published = clone(remote);
      if (!keepCurrent) { projects = remote; dirty = false; }
      accountLabel.textContent = `Gekoppeld als ${result.login}`;
      localMode = false;
      editing = true;
      closeAuth(); render();
      status.textContent = keepCurrent ? 'GitHub gekoppeld. Je lokale concept staat klaar om te publiceren.' : localDraft && !same(localDraft.projects, projects) ? 'GitHub gekoppeld. Je ziet de online versie. Gebruik Lokaal concept openen om eerder werk terug te halen.' : 'GitHub gekoppeld. Pas je projecten aan en klik op Opslaan en publiceren.';
    } catch (error) { authError.textContent = error.message; }
    finally { connecting = false; document.querySelector('#submit-github').disabled = false; updateButtons(); }
  });

  restoreButton.addEventListener('click', () => {
    if (!localDraft) return;
    if (!confirm('Wil je je eerder bewaarde lokale concept openen? De huidige weergave wordt vervangen. De openbare website verandert pas als je op Opslaan en publiceren klikt.')) return;
    projects = normalize(localDraft.projects); dirty = true; revision++; render();
    status.textContent = 'Lokaal concept geopend. Controleer het en klik op Opslaan en publiceren om dit online te zetten.';
  });

  document.querySelector('#refresh-published').addEventListener('click', async () => {
    if (!publisher.connected) { showAuth(); return; }
    if (dirty && !confirm('Wil je de nieuwste online versie openen? Je huidige concept blijft als lokaal concept bewaard en kan met Lokaal concept openen teruggezet worden.')) return;
    setWorking(true);
    try {
      const remote = await publisher.remote();
      published = normalize(remote.document.projects);
      publisher.baseSha = remote.sha;
      projects = clone(published); dirty = false; revision++; render();
      status.textContent = 'De nieuwste online versie is geopend. Je eerdere lokale concept blijft beschikbaar.';
    } catch (error) { status.textContent = error.message; }
    finally { setWorking(false); }
  });

  document.querySelector('#disconnect-github').addEventListener('click', () => {
    publisher.disconnect(); tokenInput.value = ''; localMode = false;
    if (dirty) saveCleanDraft();
    editing = false; projects = clone(published); dirty = false; render();
    status.textContent = 'Uitgelogd. Je ziet de gepubliceerde versie. Je lokale concept blijft op dit apparaat bewaard.';
  });

  publishButton.addEventListener('click', async () => {
    if (!publisher.connected) { showAuth(); return; }
    if (working || booting) return;
    const snapshot = clone(projects);
    const startedRevision = revision;
    setWorking(true);
    // Busy is shared with the existing form to block saving during the request.
    busy++;
    try {
      const result = await publisher.publish(snapshot, { onProgress: message => { status.textContent = message; } });
      published = normalize(result.document.projects);
      dirty = revision !== startedRevision;
      // Keep local data URLs while Pages deploys the newly uploaded photos.
      saveCleanDraft();
      status.textContent = 'Opgeslagen op GitHub. Je openbare website wordt nu bijgewerkt…';
      lastPublication = { ...result, revision: startedRevision, attempts: 0 };
      if (publicationWatcher) clearTimeout(publicationWatcher);
      publicationWatcher = setTimeout(checkPublication, 7000);
    } catch (error) {
      status.textContent = error.message;
      if (!publisher.connected) accountLabel.hidden = true;
    } finally { busy--; setWorking(false); }
  });

  async function checkPublication() {
    const expected = lastPublication;
    if (!expected) return;
    try {
      const url = new URL('data/portfolio.json', PortfolioGitHub.SITE_URL);
      url.searchParams.set('publication', `${expected.commitSha}-${expected.attempts}`);
      const response = await fetch(url, { cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(10000) });
      if (response.ok) {
        const document = await response.json();
        if (lastPublication !== expected) return;
        if (document.updatedAt === expected.document.updatedAt) {
          if (revision === expected.revision && !dirty) {
            projects = normalize(document.projects); published = clone(projects); saveCleanDraft(); render();
            status.textContent = 'Gepubliceerd! Je wijzigingen zijn nu zichtbaar voor iedereen.';
          } else status.textContent = 'De vorige versie staat online. Je nieuwe concept heeft nog ongepubliceerde wijzigingen.';
          lastPublication = null; publicationWatcher = null; return;
        }
      }
    } catch { /* Save succeeded; delivery can be delayed. Never report that saving failed. */ }
    if (lastPublication !== expected) return;
    expected.attempts++;
    if (expected.attempts < 16) publicationWatcher = setTimeout(checkPublication, 7000);
    else {
      if (!dirty) status.textContent = 'Opgeslagen op GitHub. Het online zetten duurt langer dan normaal. Controleer je website over enkele minuten.';
      lastPublication = null; publicationWatcher = null;
    }
  }

  window.addEventListener('beforeunload', event => { if (dirty || working) { event.preventDefault(); event.returnValue = ''; } });
  async function bootstrap() {
    updateButtons();
    try {
      if (location.protocol === 'file:') return;
      const response = await fetch(new URL('data/portfolio.json', document.baseURI), { cache: 'no-store', signal: AbortSignal.timeout(12000) });
      if (!response.ok) throw Error();
      const payload = await response.json();
      projects = normalize(payload.projects); published = clone(projects); render();
    } catch { status.textContent = 'De nieuwste online versie kon niet worden geladen. Herlaad de pagina of probeer later opnieuw.'; }
    finally { booting = false; updateButtons(); }
  }
  bootstrap();
})();
