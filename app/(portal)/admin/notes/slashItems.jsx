import { createElement } from 'react';
import { filterSuggestionItems, insertOrUpdateBlockForSlashMenu } from '@blocknote/core/extensions';
import {
  ChevronRight,
  Code,
  Divider,
  FileUp,
  Gauge,
  Heading,
  LinkIcon,
  List,
  ListCheck,
  ListNumbers,
  Page,
  Picture,
  Quote,
  Table,
  Text,
} from '@/components/workspace/icons';

// What "/" offers. Every item also answers to its Korean name, so /제목 or /표 works without
// switching the keyboard.
export function slashItems(editor, actions, query) {
  const item = (title, icon, group, aliases, onItemClick) => ({
    title,
    group,
    aliases,
    size: 'small',
    icon: createElement(icon, { size: 17 }),
    onItemClick,
  });
  const block = (title, icon, aliases, type) =>
    item(title, icon, 'Basic', aliases, () => void insertOrUpdateBlockForSlashMenu(editor, type));
  const emptyTable = {
    type: 'table',
    content: {
      type: 'tableContent',
      headerRows: 1,
      rows: Array.from({ length: 3 }, () => ({ cells: ['', '', ''] })),
    },
  };
  return filterSuggestionItems(
    [
      block('Text', Text, ['paragraph', 'p', '본문', '텍스트'], { type: 'paragraph' }),
      block('Heading 1', Heading, ['h1', 'title', '제목', '제목1'], { type: 'heading', props: { level: 1 } }),
      block('Heading 2', Heading, ['h2', '제목', '제목2'], { type: 'heading', props: { level: 2 } }),
      block('Heading 3', Heading, ['h3', '제목', '제목3'], { type: 'heading', props: { level: 3 } }),
      block('To-do list', ListCheck, ['todo', 'task', 'check', '체크', '할일', '할 일'], {
        type: 'checkListItem',
      }),
      block('Bulleted list', List, ['ul', 'bullet', '목록', '글머리'], { type: 'bulletListItem' }),
      block('Numbered list', ListNumbers, ['ol', 'number', '번호', '목록'], { type: 'numberedListItem' }),
      block('Toggle', ChevronRight, ['collapse', 'details', '토글', '접기'], { type: 'toggleListItem' }),
      block('Table', Table, ['grid', 'rows', '표', '테이블'], emptyTable),
      block('Quote', Quote, ['blockquote', '인용'], { type: 'quote' }),
      block('Code', Code, ['codeblock', 'pre', '코드'], { type: 'codeBlock' }),
      block('Divider', Divider, ['hr', 'line', '구분선', '줄'], { type: 'divider' }),
      item('Picture', Picture, 'Add', ['image', 'photo', '사진', '이미지', '그림'], actions.image),
      item('File', FileUp, 'Add', ['attachment', 'pdf', '파일', '첨부'], actions.file),
      item(
        'New note inside this one',
        Page,
        'Add',
        ['subpage', 'child', 'page', '하위', '새 노트', '페이지'],
        actions.newNote,
      ),
      item(
        'Link to a note',
        LinkIcon,
        'Add',
        ['mention', 'reference', '노트', '링크', '연결'],
        actions.linkNote,
      ),
      item(
        'Dashboard',
        Gauge,
        'Add',
        ['chart', 'graph', 'report', 'numbers', '대시보드', '차트', '그래프'],
        actions.dashboard,
      ),
    ],
    query,
  );
}
