import { apiToBlock } from '@/lib/workspace/blocks';

// Ways to start a note.
const heading = (text) => ({ type: 'heading', level: 2, text });
const line = (text) => ({ type: 'paragraph', text });
const point = () => ({ type: 'bulleted_list_item', text: '' });
const todo = (text = '') => ({ type: 'check_list_item', text });

export const TEMPLATES = [
  {
    key: 'meeting',
    icon: '💬',
    title: 'Meeting notes',
    about: 'What was said, what was decided, who does what',
    blocks: [
      line('**Date:** '),
      line('**Who was there:** '),
      heading('What we talked about'),
      point(),
      heading('Decisions'),
      point(),
      heading('To do'),
      todo(),
    ],
  },
  {
    key: 'week',
    icon: '✅',
    title: 'This week',
    about: 'A to-do list for each day',
    blocks: ['Must happen this week', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'].flatMap(
      (day) => [heading(day), todo()],
    ),
  },
  {
    key: 'parent',
    icon: '👪',
    title: 'Parent conversation',
    about: 'A record of a call or a meeting with a family',
    blocks: [
      line('**Family:** '),
      line('**Date:** '),
      line('**Phone, email or in person:** '),
      heading('What they asked'),
      point(),
      heading('What we answered'),
      point(),
      heading('Follow up'),
      todo(),
    ],
  },
  {
    key: 'term',
    icon: '📅',
    title: 'Term checklist',
    about: 'Everything to prepare before a new term',
    blocks: [
      heading('Before registration opens'),
      todo('Class list, times and teachers'),
      todo('Prices and materials fees'),
      todo('Registration dates on the website'),
      heading('While registration is open'),
      todo('Placement requests answered'),
      todo('Invoices sent'),
      todo('Families who have not registered yet'),
      heading('Before the first day'),
      todo('Rooms and books'),
      todo('Class rosters to the teachers'),
      todo('Welcome email to families'),
    ],
  },
];

export const templateBlocks = (template) => template.blocks.map((b) => apiToBlock(b));
