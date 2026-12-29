/* Incrementally reads newly appended lines from a JSONL file without re-reading the whole history. */
import { open, stat } from 'node:fs/promises';

export type TailOutcome = 'same' | 'more' | 'reset';

export class JsonlTail {
  private readonly file: string;
  private offset = 0;
  private carry = '';

  constructor(file: string) {
    this.file = file;
  }

  async read(onLine: (line: string) => void): Promise<TailOutcome> {
    let size: number;
    try {
      size = (await stat(this.file)).size;
    } catch {
      return 'same';
    }
    if (size < this.offset) {
      this.offset = 0;
      this.carry = '';
      return 'reset';
    }
    if (size === this.offset) return 'same';

    const handle = await open(this.file, 'r');
    try {
      const length = size - this.offset;
      const buffer = Buffer.alloc(length);
      const { bytesRead } = await handle.read(buffer, 0, length, this.offset);
      this.offset += bytesRead;
      const chunk = this.carry + buffer.toString('utf8', 0, bytesRead);
      const parts = chunk.split('\n');
      this.carry = parts.pop() ?? '';
      for (const raw of parts) {
        const line = raw.replace(/\r$/, '');
        if (line) onLine(line);
      }
      return 'more';
    } finally {
      await handle.close();
    }
  }
}
