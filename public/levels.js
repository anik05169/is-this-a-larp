// Made-up projects. Every one has at least one file that proves the answer.
const f = (name, code) => ({ name, code });

export const LEVELS = [
  { project: 'vibescore', claim: 'AI-powered resume scoring', larp: true, why: 'The score is a random number after a two-second nap. OpenAI is installed and never used.', files: [
    f('package.json', '"dependencies": {\n  "express": "^5.0.0",\n  "openai": "^6.0.0"\n}'),
    f('score.js', 'export async function score(text) {\n  await sleep(2000);\n  return Math.floor(Math.random() * 30) + 70;\n}')] },
  { project: 'notesync', claim: 'Real-time sync across all your devices', larp: true, why: 'The sync button only changes its own label.', files: [
    f('Sync.jsx', '<button onClick={() => setLabel("Synced!")}>\n  {label}\n</button>'),
    f('README.md', '## Sync\nOur sync engine is blazing fast and\nenterprise grade.')] },
  { project: 'tinyslug', claim: 'Handles accents like é and ü', larp: false, why: 'Three lines, and they work. Small is not the same as fake.', files: [
    f('index.js', 'export const slug = (s) => s\n  .normalize("NFD")\n  .replace(/[\\u0300-\\u036f]/g, "")\n  .toLowerCase().replace(/[^a-z0-9]+/g, "-");'),
    f('test.js', 'test("accents", () => {\n  equal(slug("Café Über"), "cafe-uber");\n});')] },
  { project: 'lockbox', claim: 'Military-grade password encryption', larp: true, why: 'Base64 is not encryption. Anyone can reverse it.', files: [
    f('crypto.js', 'export const encrypt = (password) =>\n  Buffer.from(password).toString("base64");'),
    f('db.js', 'await db.users.insert({\n  email,\n  password: encrypt(password),\n});')] },
  { project: 'chatlite', claim: 'Live chat over WebSockets', larp: false, why: 'Each message really goes out to every connected client.', files: [
    f('server.js', 'wss.on("connection", (ws) => {\n  ws.on("message", (msg) => {\n    for (const c of wss.clients) c.send(String(msg));\n  });\n});'),
    f('TODO.md', '- [ ] make it pretty\n- [ ] typing indicator\n- [ ] sleep')] },
  { project: 'testify-pro', claim: '100% test coverage', larp: true, why: 'It has one test, and that test checks that true is true.', files: [
    f('app.test.js', 'test("everything works", () => {\n  expect(true).toBe(true);\n});'),
    f('ci.yml', '- run: npm test\n- run: echo "coverage: 100%"')] },
  { project: 'askdocs', claim: 'Answers questions about your PDFs with AI', larp: false, why: 'It reads the PDF and sends the text to a model. Needing an API key does not make it fake.', files: [
    f('.env.example', 'GEMINI_API_KEY='),
    f('ask.js', 'const text = await readPdf(file);\nconst res = await ai.interactions.create({\n  model: "gemini-helium",\n  input: `${text}\\n\\nQuestion: ${question}`,\n});\nreturn res.output_text;')] },
  { project: 'shopfast', claim: 'Secure checkout with Stripe', larp: true, why: 'Every order is marked paid. Stripe is never called.', files: [
    f('checkout.js', '// TODO: stripe\nexport async function pay(cart) {\n  return { status: "paid", total: cart.total };\n}'),
    f('Footer.jsx', '<img src="/powered-by-stripe.png" />')] },
  { project: 'darkmode-kit', claim: 'Remembers your theme between visits', larp: false, why: 'It saves the choice and reads it back on load.', files: [
    f('theme.js', 'const saved = localStorage.getItem("theme");\nif (saved) document.body.dataset.theme = saved;\n\nexport function setTheme(t) {\n  document.body.dataset.theme = t;\n  localStorage.setItem("theme", t);\n}'),
    f('README.md', 'made this at 3am, sorry about the code')] },
  { project: 'ratelimitr', claim: 'Blocks users after 5 requests a minute', larp: false, why: 'It counts recent requests per user and turns the sixth one away.', files: [
    f('limit.js', 'const recent = (hits.get(ip) ?? [])\n  .filter((t) => Date.now() - t < 60_000);\nif (recent.length >= 5) return res.sendStatus(429);\nhits.set(ip, [...recent, Date.now()]);'),
    f('CHANGELOG.md', '0.0.2 fixed the bug where it blocked nobody\n0.0.1 blocked nobody')] },
];
