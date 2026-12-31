// The website as it was when the editor arrived, page by page, in English and Korean. It becomes the
// first draft the first time somebody opens the editor, and is not read again after that.
import seed from './seed.json';

export const seedDraft = () => structuredClone(seed);
