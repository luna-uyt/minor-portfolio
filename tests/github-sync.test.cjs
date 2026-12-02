const test = require('node:test');
const assert = require('node:assert/strict');
const { webcrypto } = require('node:crypto');
const { Publisher } = require('../github-sync.js');
const TOKEN = 'github_pat_this_is_only_a_fake_test_credential';
const prefix = '/repos/luna-uyt/minor-portfolio';
const doc = { version: 2, projects: [{ id: 'one', title: 'Circulair ♻️', image: '', photos: [] }] };

function fixture(options = {}) {
  const calls = [];
  let blobs = 0;
  const fetcher = async (url, request) => {
    const path = new URL(url).pathname;
    const body = request.body ? JSON.parse(request.body) : undefined;
    calls.push({ path, method: request.method, body, request });
    let data, status = 200;
    if (path === '/user') { data = { login: options.login || 'luna-uyt' }; status = options.authStatus || 200; }
    else if (path === prefix) data = { permissions: { push: options.push !== false } };
    else if (path === `${prefix}/contents/data/portfolio.json`) data = { sha: 'data-before', encoding: 'base64', content: Buffer.from(JSON.stringify(doc)).toString('base64') };
    else if (path === `${prefix}/git/ref/heads/main`) data = { object: { sha: 'head-before' } };
    else if (path === `${prefix}/git/commits/head-before`) data = { tree: { sha: 'tree-before' } };
    else if (path === `${prefix}/git/trees/tree-before`) data = { truncated: !!options.truncated, tree: [{ path: 'data/portfolio.json', sha: options.dataSha || 'data-before' }, ...(options.extraFiles || [])] };
    else if (path === `${prefix}/git/blobs`) data = { sha: `blob-${++blobs}` };
    else if (path === `${prefix}/git/trees`) data = { sha: 'tree-after' };
    else if (path === `${prefix}/git/commits`) data = { sha: 'head-after' };
    else if (path === `${prefix}/git/refs/heads/main`) { data = {}; status = options.refStatus || 200; }
    else throw Error(`Unexpected request: ${path}`);
    return { status, ok: status >= 200 && status < 300, json: async () => data };
  };
  return { calls, publisher: new Publisher({ fetcher, cryptoProvider: webcrypto }) };
}

test('owner can connect; Unicode content decodes; credential is not serialized', async () => {
  const { publisher, calls } = fixture();
  const result = await publisher.connect(TOKEN);
  assert.equal(result.document.projects[0].title, 'Circulair ♻️');
  assert.equal(publisher.baseSha, 'data-before');
  assert.equal(publisher.connected, true);
  assert.equal(JSON.stringify(publisher).includes(TOKEN), false);
  assert.ok(calls.every(c => c.request.redirect === 'error'));
});

test('wrong account and missing push permission cannot connect', async () => {
  for (const options of [{ login: 'someone-else' }, { push: false }]) {
    const { publisher, calls } = fixture(options);
    await assert.rejects(() => publisher.connect(TOKEN));
    assert.equal(publisher.connected, false);
    assert.ok(calls.every(c => c.method === 'GET'));
  }
});

test('expired credential leaves no authenticated session', async () => {
  const { publisher } = fixture({ authStatus: 401 });
  await assert.rejects(() => publisher.connect(TOKEN), { code: 'auth' });
  assert.equal(publisher.connected, false);
  await assert.rejects(() => publisher.publish(doc.projects), { code: 'auth' });
});

test('publishes the data atomically without overwriting existing source files', async () => {
  const { publisher, calls } = fixture();
  await publisher.connect(TOKEN);
  const result = await publisher.publish(doc.projects);
  const tree = calls.find(c => c.path === `${prefix}/git/trees` && c.method === 'POST');
  assert.equal(tree.body.base_tree, 'tree-before');
  assert.deepEqual(tree.body.tree.map(e => e.path), ['data/portfolio.json']);
  const commit = calls.find(c => c.path === `${prefix}/git/commits` && c.method === 'POST');
  assert.deepEqual(commit.body.parents, ['head-before']);
  const update = calls.find(c => c.method === 'PATCH');
  assert.deepEqual(update.body, { sha: 'head-after', force: false });
  assert.equal(result.commitSha, 'head-after');
  assert.equal(publisher.baseSha, result.dataSha);
  assert.ok(!JSON.stringify(result.document).includes(TOKEN));
});

test('new photos upload once, and shared references use the same path', async () => {
  const { publisher, calls } = fixture();
  await publisher.connect(TOKEN);
  const image = `data:image/jpeg;base64,${Buffer.from('test-image-bytes').toString('base64')}`;
  const input = [{ id: 'photo', title: 'Foto', image, photos: [{ src: image, alt: 'Test' }] }];
  const result = await publisher.publish(input);
  assert.equal(input[0].image, image, 'publishing must not mutate the local draft');
  assert.match(result.document.projects[0].image, /^assets\/uploads\/[a-f0-9]{64}\.jpg$/);
  assert.equal(result.document.projects[0].photos[0].src, result.document.projects[0].image);
  const blobs = calls.filter(c => c.path === `${prefix}/git/blobs`);
  assert.equal(blobs.length, 2, 'one image blob and one JSON blob');
  assert.equal(blobs[0].body.encoding, 'base64');
  assert.equal(blobs[1].body.encoding, 'utf-8');
});

test('never overwrites a newer published document', async () => {
  const { publisher, calls } = fixture({ dataSha: 'newer-data' });
  await publisher.connect(TOKEN);
  await assert.rejects(() => publisher.publish(doc.projects), { code: 'conflict' });
  assert.ok(calls.every(c => c.method === 'GET'));
  assert.equal(publisher.baseSha, 'data-before');
  assert.equal(publisher.publishing, false);
});

test('concurrent branch update is rejected with force:false, and base version stays unchanged', async () => {
  const { publisher, calls } = fixture({ refStatus: 422 });
  await publisher.connect(TOKEN);
  await assert.rejects(() => publisher.publish(doc.projects), { code: 'conflict' });
  assert.equal(calls.find(c => c.method === 'PATCH').body.force, false);
  assert.equal(publisher.baseSha, 'data-before');
  assert.equal(publisher.publishing, false);
});

test('invalid images and incomplete trees cannot update the live branch', async () => {
  const { publisher, calls } = fixture();
  await publisher.connect(TOKEN);
  await assert.rejects(() => publisher.publish([{ title: 'Invalid', image: 'data:text/html;base64,AAAA' }]), { code: 'image' });
  assert.ok(calls.every(c => c.method === 'GET'));
  const truncated = fixture({ truncated: true });
  await truncated.publisher.connect(TOKEN);
  await assert.rejects(() => truncated.publisher.publish(doc.projects), { code: 'data' });
  assert.ok(truncated.calls.every(c => c.method === 'GET'));
});

test('network errors are readable and do not expose credentials', async () => {
  const publisher = new Publisher({ fetcher: async () => { throw Error(TOKEN); } });
  await assert.rejects(() => publisher.connect(TOKEN), error => error.code === 'network' && !error.message.includes(TOKEN));
  assert.equal(publisher.connected, false);
});

test('logout blocks later publishing and refuses external API paths', async () => {
  const { publisher } = fixture();
  await publisher.connect(TOKEN);
  publisher.disconnect();
  await assert.rejects(() => publisher.publish(doc.projects), { code: 'auth' });
  await assert.rejects(() => publisher.request('//evil.example/path'), { code: 'address' });
});
