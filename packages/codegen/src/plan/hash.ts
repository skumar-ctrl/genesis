import { contentHash } from '../write/markers.js';

export function hashContent(content: string): string {
  return contentHash(content);
}
