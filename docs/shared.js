export const IMAGE_PATH = /^images\/[a-f0-9]{64}\.webp$/;
export function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
export function makeLorebook(personas) {
  return { entries: Object.fromEntries(personas.map((p, uid) => [uid, {
    uid, key: p.keywords?.length ? p.keywords : [p.name], keysecondary: [], comment: p.name,
    content: p.sheet, constant: false, selective: true, selectiveLogic: 0, order: 100,
    position: 0, disable: false, probability: 100, useProbability: true, depth: 4, displayIndex: uid
  }])) };
}
