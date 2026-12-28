import { TRANSACTION_NOTE_MAX_LENGTH } from '@/lib/transaction-note';

/**
 * The note a payee merge leaves on a row: the old name appended, by the rules
 * of the server's `keepOldPayeeNameInDescription`. Applied to the note an open
 * editor holds, so saving it does not drop the name.
 */
export function noteKeepingPayeeName(note: string, oldName: string, newName: string): string {
  const name = oldName.trim();
  if (!name || name.toLowerCase() === newName.toLowerCase()) return note;
  if (note.toLowerCase().includes(name.toLowerCase())) return note;
  if (!note.trim()) return name;
  const combined = `${note}; ${name}`;
  return combined.length <= TRANSACTION_NOTE_MAX_LENGTH ? combined : note;
}
