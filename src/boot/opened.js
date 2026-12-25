// The moment the app comes out from behind its start. Work that would make the start stutter waits for it.
let ok; export const opened = new Promise(r => { ok = r; }); export const open = () => ok(undefined);
