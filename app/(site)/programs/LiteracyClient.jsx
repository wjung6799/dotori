'use client';

import { Fragment, useEffect, useState } from 'react';
import Link from 'next/link';

// English Literacy page: diagnostic-based placement into four levels, with an
// English/Korean toggle. All copy lives in the T object below (en/ko mirror
// each other) so the two languages stay in sync.

// Level colors follow the level icons: acorn orange, then greens deepening
// into oak brown as students grow.
const LEVEL_COLORS = {
  acorn: '#E89B3C',
  sprout: '#8FAF6A',
  sapling: '#55743F',
  oak: '#5F4630',
  korean: '#7d9bc1',
  math: '#4f8a8b',
  phonics: '#c98a3d',
  workshop: '#a58ec4',
  neutral: '#cfc6b8',
};

// Cell backgrounds for the placement table's level column.
const LEVEL_CELL = {
  acorn: { background: '#E89B3C', color: '#4a3c28' },
  sprout: { background: '#8FAF6A', color: '#3d4a1f' },
  sapling: { background: '#55743F', color: '#fff' },
  oak: { background: '#5F4630', color: '#fff' },
};

/* ── Level icons (acorn growing into an oak) ── */
const AcornIcon = ({ size = 18 }) => (
  <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
    <g transform="translate(13.40,9.75) scale(1.550)">
      <path d="M12 2.6 C12 1 12.7 0.4 13.2 0.2" stroke="#5F4630" strokeWidth="1.7" fill="none" strokeLinecap="round" />
      <path d="M0.8 8.2 C0.8 4.4 5.8 1.9 12 1.9 C18.2 1.9 23.2 4.4 23.2 8.2 C23.2 9.9 22 10.8 20.4 10.8 L3.6 10.8 C2 10.8 0.8 9.9 0.8 8.2 Z" fill="#7A5C3E" />
      <path d="M3 11.4 L21 11.4 C21 22.4 17.4 29.4 12 29.4 C6.6 29.4 3 22.4 3 11.4 Z" fill="#E89B3C" />
      <path d="M7.6 14.6 C6.8 19 7.1 23.2 8.6 26.4" stroke="#F7C784" strokeWidth="1.7" fill="none" strokeLinecap="round" opacity="0.8" />
    </g>
  </svg>
);

const SproutIcon = ({ size = 18 }) => (
  <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
    <path d="M32 44 C32 34 32 26 32 17" stroke="#55743F" strokeWidth="3" fill="none" strokeLinecap="round" />
    <g transform="translate(31,25) rotate(202)">
      <path d="M0 0 C5.1 -6.4 12.24 -6.4 17 0 C12.24 6.4 5.1 6.4 0 0 Z" fill="#8FAF6A" />
    </g>
    <g transform="translate(33,19) rotate(-22)">
      <path d="M0 0 C5.7 -7.0 13.68 -7.0 19 0 C13.68 7.0 5.7 7.0 0 0 Z" fill="#55743F" />
    </g>
    <g transform="translate(19.40,31.25) scale(1.050)">
      <path d="M12 2.6 C12 1 12.7 0.4 13.2 0.2" stroke="#5F4630" strokeWidth="1.7" fill="none" strokeLinecap="round" />
      <path d="M0.8 8.2 C0.8 4.4 5.8 1.9 12 1.9 C18.2 1.9 23.2 4.4 23.2 8.2 C23.2 9.9 22 10.8 20.4 10.8 L3.6 10.8 C2 10.8 0.8 9.9 0.8 8.2 Z" fill="#7A5C3E" />
      <path d="M3 11.4 L21 11.4 C21 22.4 17.4 29.4 12 29.4 C6.6 29.4 3 22.4 3 11.4 Z" fill="#E89B3C" />
      <path d="M7.6 14.6 C6.8 19 7.1 23.2 8.6 26.4" stroke="#F7C784" strokeWidth="1.7" fill="none" strokeLinecap="round" opacity="0.8" />
    </g>
  </svg>
);

const SaplingIcon = ({ size = 18 }) => (
  <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
    <path d="M30.6 57 L30.6 30 L33.4 30 L33.4 57 Z" fill="#7A5C3E" />
    <path d="M32 40 L23.5 33.5" stroke="#7A5C3E" strokeWidth="2.4" strokeLinecap="round" />
    <path d="M32 36 L40.5 30" stroke="#7A5C3E" strokeWidth="2.4" strokeLinecap="round" />
    <circle cx="22.5" cy="28" r="8.4" fill="#55743F" />
    <circle cx="41.5" cy="28" r="8.4" fill="#55743F" />
    <circle cx="32" cy="15.5" r="8.0" fill="#55743F" />
    <circle cx="32" cy="22" r="10.8" fill="#8FAF6A" />
    <circle cx="24.5" cy="24" r="7.6" fill="#8FAF6A" />
    <circle cx="39.5" cy="24" r="7.6" fill="#8FAF6A" />
  </svg>
);

const OakIcon = ({ size = 18 }) => (
  <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
    <path d="M27.2 58 C28.6 50 29.2 43 29.2 33 L34.8 33 C34.8 43 35.4 50 36.8 58 Z" fill="#7A5C3E" />
    <path d="M32 40 L21 32" stroke="#7A5C3E" strokeWidth="3" strokeLinecap="round" />
    <path d="M32 37 L43.5 30" stroke="#7A5C3E" strokeWidth="3" strokeLinecap="round" />
    <circle cx="16.5" cy="27" r="9.4" fill="#55743F" />
    <circle cx="47.5" cy="27" r="9.4" fill="#55743F" />
    <circle cx="32" cy="12.5" r="9.6" fill="#55743F" />
    <circle cx="22" cy="32" r="9.0" fill="#55743F" />
    <circle cx="42" cy="32" r="9.0" fill="#55743F" />
    <circle cx="24" cy="22" r="11.0" fill="#8FAF6A" />
    <circle cx="40" cy="22" r="11.0" fill="#8FAF6A" />
    <circle cx="32" cy="27" r="12.2" fill="#8FAF6A" />
    <circle cx="32" cy="16" r="8.6" fill="#8FAF6A" />
    <g transform="translate(15.70,32.50) scale(0.400)">
      <path d="M12 2.6 C12 1 12.7 0.4 13.2 0.2" stroke="#5F4630" strokeWidth="1.7" fill="none" strokeLinecap="round" />
      <path d="M0.8 8.2 C0.8 4.4 5.8 1.9 12 1.9 C18.2 1.9 23.2 4.4 23.2 8.2 C23.2 9.9 22 10.8 20.4 10.8 L3.6 10.8 C2 10.8 0.8 9.9 0.8 8.2 Z" fill="#7A5C3E" />
      <path d="M3 11.4 L21 11.4 C21 22.4 17.4 29.4 12 29.4 C6.6 29.4 3 22.4 3 11.4 Z" fill="#E89B3C" />
    </g>
    <g transform="translate(38.70,33.50) scale(0.400)">
      <path d="M12 2.6 C12 1 12.7 0.4 13.2 0.2" stroke="#5F4630" strokeWidth="1.7" fill="none" strokeLinecap="round" />
      <path d="M0.8 8.2 C0.8 4.4 5.8 1.9 12 1.9 C18.2 1.9 23.2 4.4 23.2 8.2 C23.2 9.9 22 10.8 20.4 10.8 L3.6 10.8 C2 10.8 0.8 9.9 0.8 8.2 Z" fill="#7A5C3E" />
      <path d="M3 11.4 L21 11.4 C21 22.4 17.4 29.4 12 29.4 C6.6 29.4 3 22.4 3 11.4 Z" fill="#E89B3C" />
    </g>
  </svg>
);

const LEVEL_ICONS = { acorn: AcornIcon, sprout: SproutIcon, sapling: SaplingIcon, oak: OakIcon };

const T = {
  en: {
    heading: 'English Literacy',
    introParts: {
      before: 'Every new student begins with a ',
      link: 'placement assessment',
      after:
        ' of reading and writing. Placement is based on demonstrated literacy rather than grade, and each student is assigned to one of four levels: ',
      levels: 'Acorn · Sprout · Sapling · Oak',
      after2: '.',
    },
    // Stacked full-width cards; the left bar and tag colour alternate down
    // the list. meta is shown in small caps, joined with dots.
    cards: [
      {
        title: 'Core Literacy',
        tag: 'Structured Reading & Writing Instruction',
        body: 'A systematic, step-by-step course in sentence construction, reading comprehension, written responses, and writing across genres. Students learn how to organize ideas, support answers with text evidence, and plan, draft, revise, and edit their work.',
        meta: ['80 min / week', 'Acorn–Oak', 'Placement by reading level'],
      },
      {
        title: 'Book Club',
        tag: 'Read · Discuss · Think',
        body: 'Using full books as a starting point, students build vocabulary, literary and nonfiction comprehension skills, speaking and discussion skills, critical thinking, and background knowledge. Guided book talks help students explain their ideas and listen to different perspectives.',
        meta: ['80 min / week', 'Acorn–Oak', 'Placement by reading level'],
      },
      {
        title: 'Vocabulary Builders',
        tag: 'Word Study',
        body: 'Students expand vocabulary through context, word relationships, prefixes, roots, and suffixes.',
        meta: ['80 min / week', 'Sprout & Sapling'],
      },
      {
        title: "Writer's Workshop",
        tag: 'From Manuscript to Published Book',
        body: 'Students write and revise original manuscripts with individual teacher guidance. They have the opportunity for formal publication in a real book with an ISBN, credited as co-authors.',
        meta: ['120 min / week', 'Sapling & above'],
      },
    ],
    tableTitle: 'Placement Levels',
    tableHead: ['Level', 'Grade', 'Reading level', 'Core Literacy focus', 'Book Club anchor titles', 'Writing goal'],
    levels: [
      {
        key: 'acorn',
        name: 'Acorn',
        grade: 'K–1',
        reading: '100–600L · F&P I–M',
        focus: 'Fluency, main idea & detail, sequence & basic cause–effect',
        books: 'Fly Guy · Mercy Watson · Frog and Toad',
        writing: 'Full sentences to a paragraph',
      },
      {
        key: 'sprout',
        name: 'Sprout',
        grade: '2–3',
        reading: '500–900L · F&P N–S',
        focus: 'Inference, text structure, finding evidence, morphology',
        books: "Charlotte's Web · Frindle · The Mouse and the Motorcycle",
        writing: 'Multi-paragraph, citing evidence',
      },
      {
        key: 'sapling',
        name: 'Sapling',
        grade: '4–5',
        reading: '800–1150L · F&P T–Y',
        focus: 'Theme, argument, tone, comparing texts',
        books: 'Wonder · Hatchet · Holes',
        writing: 'Thesis essay, addressing counterpoints',
      },
      {
        key: 'oak',
        name: 'Oak',
        grade: '6–8',
        reading: '1050L+ · F&P Z–Z+',
        focus: 'Evaluating evidence, rhetorical analysis, synthesis',
        books: 'Animal Farm · The Giver · Linked',
        writing: 'Sophisticated argument, analysis of literary devices',
      },
    ],
    scheduleTitle: 'Weekly Schedule',
    legendTitle: 'Levels',
    legend: [
      { key: 'acorn', label: 'Acorn · K–1' },
      { key: 'sprout', label: 'Sprout · Grades 2–3' },
      { key: 'sapling', label: 'Sapling · Grades 4–5' },
      { key: 'oak', label: 'Oak · Grades 6–8' },
    ],
    // The catalog grid shows Sat and Sun only when something is placed there.
    days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
    scheduleEmpty: 'The schedule for this term is being finalized.',
    // The card shown while the office has the timetable hidden.
    soonTag: 'Coming soon',
    soonTitle: (term) => (term ? `The ${term} schedule is on its way` : 'The new schedule is on its way'),
    soonBody: "We're putting the finishing touches on this term's class times. Please check back soon, or reach out with any questions.",
    soonCta: 'Contact us',
    newBadge: 'New',
    koreanClass: 'Korean Phonics (Hangeul) Lev.3',
    grades: { k1: 'K–1', g23: 'Gr. 2–3', g45: 'Gr. 4–5', g68: 'Gr. 6–8' },
    tutorNote: 'w/ Mrs. Jung',
    semiPrivateNote: 'w/ Mrs. Jung · 2:1',
    blocksNote: '90-minute blocks',
    maxStudents: (n) => `${n} student${n === 1 ? '' : 's'} max`,
    seatsLeft: (n) => `${n} spot${n === 1 ? '' : 's'} left`,
    seatsFull: 'Full',
  },
  ko: {
    heading: 'English Literacy',
    introParts: {
      before: '도토리스쿨의 모든 신규 학생은 ',
      link: '배치 평가',
      after:
        '로 시작합니다. 반은 학년이 아니라 실제 읽기·쓰기 실력을 기준으로 정하며, 평가 결과에 따라 네 단계(',
      levels: 'Acorn · Sprout · Sapling · Oak',
      after2: ') 중 한 곳에 배정됩니다.',
    },
    cards: [
      {
        title: '맞춤 문해력 수업',
        tag: '체계적인 읽기·쓰기 수업',
        body: '문장 구성, 독해, 서술형 답안 쓰기, 장르별 글쓰기를 단계별로 체계적으로 배우는 과정입니다. 생각을 정리하는 법, 본문 근거로 답을 뒷받침하는 법, 그리고 계획·초안·수정·퇴고로 이어지는 글쓰기 과정을 익힙니다.',
        meta: ['주 80분', 'Acorn–Oak', '읽기 레벨별 배정'],
      },
      {
        title: '북클럽',
        tag: '읽고 · 토론하고 · 생각하기',
        body: '한 권의 책을 출발점으로 어휘력, 문학·비문학 독해력, 말하기와 토론 능력, 비판적 사고력, 배경지식을 키웁니다. 선생님이 이끄는 책 토론을 통해 자기 생각을 설명하고 다른 관점에 귀 기울이는 법을 배웁니다.',
        meta: ['주 80분', 'Acorn–Oak', '읽기 레벨별 배정'],
      },
      {
        title: 'Vocabulary Builders',
        tag: '어휘 학습',
        body: '문맥, 단어 사이의 관계, 접두사·어근·접미사를 통해 어휘력을 넓힙니다.',
        meta: ['주 80분', 'Sprout · Sapling'],
      },
      {
        title: '출판 워크샵',
        tag: '원고에서 출판까지',
        body: '선생님의 개별 지도를 받으며 자신만의 원고를 쓰고 다듬습니다. ISBN이 부여된 실제 책으로 정식 출판하고 공동저자로 이름을 올릴 기회가 있습니다.',
        meta: ['주 120분', 'Sapling 이상'],
      },
    ],
    tableTitle: '단계별 편성 기준',
    tableHead: ['단계', '참고 학년', '읽기 수준', '맞춤 문해력 학습 초점', '북클럽 대표 도서', '쓰기 목표'],
    levels: [
      {
        key: 'acorn',
        name: 'Acorn',
        grade: 'K–1',
        reading: '100–600L · F&P I–M',
        focus: '유창성, 중심생각과 세부, 순서·기초 인과',
        books: 'Fly Guy · Mercy Watson · Frog and Toad',
        writing: '완전한 문장에서 한 문단으로',
      },
      {
        key: 'sprout',
        name: 'Sprout',
        grade: '2–3',
        reading: '500–900L · F&P N–S',
        focus: '추론, 텍스트 구조, 근거 찾기, 형태소',
        books: "Charlotte's Web · Frindle · The Mouse and the Motorcycle",
        writing: '다문단 구성, 근거 인용',
      },
      {
        key: 'sapling',
        name: 'Sapling',
        grade: '4–5',
        reading: '800–1150L · F&P T–Y',
        focus: '주제, 논증, 어조, 텍스트 간 비교',
        books: 'Wonder · Hatchet · Holes',
        writing: '논지 에세이, 반론 인식',
      },
      {
        key: 'oak',
        name: 'Oak',
        grade: '6–8',
        reading: '1050L+ · F&P Z–Z+',
        focus: '근거 평가, 수사 분석, 여러 자료 종합',
        books: 'Animal Farm · The Giver · Linked',
        writing: '정교한 논증, 문학적 기법 분석',
      },
    ],
    scheduleTitle: '주간 시간표',
    legendTitle: '단계 안내',
    legend: [
      { key: 'acorn', label: 'Acorn 도토리 · K–1학년' },
      { key: 'sprout', label: 'Sprout 새싹 · 2–3학년' },
      { key: 'sapling', label: 'Sapling 묘목 · 4–5학년' },
      { key: 'oak', label: 'Oak 참나무 · 6–8학년' },
    ],
    days: ['월', '화', '수', '목', '금', '토', '일'],
    scheduleEmpty: '이번 학기 시간표는 확정 중입니다.',
    soonTag: '곧 공개됩니다',
    soonTitle: (term) => (term ? `${term} 시간표를 준비하고 있어요` : '새 학기 시간표를 준비하고 있어요'),
    soonBody: '이번 학기 수업 시간을 마무리하는 중입니다. 곧 이곳에 올려드릴게요. 궁금한 점은 언제든 문의해 주세요.',
    soonCta: '문의하기',
    newBadge: '신규',
    koreanClass: 'Korean Phonics (한글) Lev.3',
    grades: { k1: 'K–1', g23: '2–3학년', g45: '4–5학년', g68: '6–8학년' },
    tutorNote: 'Mrs. Jung 담당',
    semiPrivateNote: 'Mrs. Jung 담당 · 2:1',
    blocksNote: '90분 수업',
    maxStudents: (n) => `정원 ${n}명`,
    seatsLeft: (n) => `${n}자리 남음`,
    seatsFull: '마감',
  },
};

// Weekly schedule data — the Fall Quarter 2026 sheet. Class names stay the same
// in both languages except the Korean class (t.koreanClass), grade badges
// (t.grades), and the tutor note (t.tutorNote). Index 0 = Monday.
//
// The built-in fallback: it shows until the office picks a term for the
// timetable in the class catalog, after which CatalogWeek draws that term.
//
// `max` is the published class size, which is a promise the school makes rather
// than a detail: "5 students max" is why a family picks a small school. It is
// stated whether or not a Class doc exists to report live seats, so the number
// never disappears from the timetable because a term has not been set up yet.
const WEEK = [
  [
    { title: 'Core Literacy', level: 'Acorn', grade: 'k1', time: '4:30–5:50', max: 4, lv: 'acorn', classKey: 'mon-core-acorn' },
    { title: 'Book Club', level: 'Sapling', grade: 'g45', time: '6:00–7:20', max: 5, lv: 'sapling', classKey: 'mon-book-sapling' },
    { title: '1:1 Private', tutor: true, time: '7:30–8:30', lv: 'neutral' },
  ],
  [
    { title: 'Core Literacy', level: 'Sprout', grade: 'g23', time: '4:30–5:50', max: 5, lv: 'sprout', classKey: 'tue-core-sprout' },
    { title: 'Core Literacy', level: 'Sapling', grade: 'g45', time: '6:00–7:20', max: 5, lv: 'sapling', classKey: 'tue-core-sapling' },
    { title: '1:1 Private', tutor: true, time: '7:30–8:30', lv: 'neutral' },
  ],
  [
    { korean: true, grade: 'k1', time: '2:30–3:50', max: 4, lv: 'korean', classKey: 'wed-korean-lev3' },
    { title: 'Book Club', level: 'Sprout', grade: 'g23', time: '4:00–5:20', max: 5, lv: 'sprout', classKey: 'wed-book-sprout' },
    { title: 'Book Club', level: 'Sapling', grade: 'g45', time: '6:00–7:20', max: 5, lv: 'sapling', classKey: 'wed-book-sapling' },
    { title: '1:1 Private', tutor: true, time: '7:30–8:30', lv: 'neutral' },
  ],
  [
    { title: 'Book Club', level: 'Sprout', grade: 'g23', time: '4:30–5:50', max: 5, lv: 'sprout', classKey: 'thu-book-sprout' },
    { title: 'Core Literacy', level: 'Oak', grade: 'g68', time: '6:00–7:20', max: 5, lv: 'oak', classKey: 'thu-core-oak' },
    { title: '1:1 Private', tutor: true, time: '7:30–8:30', lv: 'neutral' },
  ],
  [
    { title: 'Book Club', level: 'Acorn', grade: 'k1', time: '4:30–5:50', max: 4, lv: 'acorn', classKey: 'fri-book-acorn' },
    { title: 'Book Club', level: 'Oak', grade: 'g68', time: '6:00–7:20', max: 5, lv: 'oak', classKey: 'fri-book-oak' },
    { title: '1:1 Private', tutor: true, time: '7:30–8:30', lv: 'neutral' },
  ],
  [
    {
      title: 'Semi-Private Lessons',
      tutor: true,
      semiPrivate: true,
      times: ['9:00–10:30', '10:30–12:00', '1:00–2:30', '2:30–4:00', '4:00–5:30'],
      blocks: true,
      lv: 'neutral',
    },
  ],
];

// "New" beside a class's grade badge (catalog timetable only). The acorn
// orange with the placement table's dark text on it. Inline and small, so it
// sits in the title's line box; if it wraps, it costs one line, like any
// wrapped title.
const NEW_PILL = {
  display: 'inline-block',
  marginLeft: '0.3rem',
  padding: '0 0.4rem',
  borderRadius: 999,
  background: '#E89B3C',
  color: '#4a3c28',
  fontSize: '0.64rem',
  fontWeight: 700,
  lineHeight: 1.5,
  letterSpacing: '0.02em',
  whiteSpace: 'nowrap',
  verticalAlign: '0.08em',
};

// The term the office chose in the class catalog (lib/publicSchedule.js), laid
// out with the built-in sheet's cells: same classes, same colours, but columns
// and blocks come from the data. Seats arrive with the page, so nothing is
// fetched here.
function CatalogWeek({ days, dayIndexes, t, lang }) {
  if (!days.some((col) => col.length > 0)) {
    return <p style={{ color: '#6b5b47', margin: 0 }}>{t.scheduleEmpty}</p>;
  }
  const ko = lang === 'ko';
  // Which day each column is (an empty Saturday is left out when a Sunday has
  // classes). Older payloads without it are Mon→ in order.
  const heads = days.map((_, i) => t.days[Array.isArray(dayIndexes) ? dayIndexes[i] : i]);
  return (
    <div className="lit-week-wrap">
      {/* The stylesheet's grid is the built-in sheet's six columns. Here the
          data decides: Mon–Fri, plus Sat/Sun when something is placed there.
          The minimum width scales with the count so each day keeps the width
          it has on the sheet; on a phone the wrapper scrolls sideways as
          before, and on a wide screen five columns simply fill the row. */}
      <div
        className="lit-week"
        style={{ gridTemplateColumns: `repeat(${days.length}, 1fr)`, minWidth: Math.round((860 / 6) * days.length) }}
      >
        {heads.map((d, i) => (
          <div className="lit-day-head" key={d} style={{ gridColumn: i + 1, gridRow: 1 }}>{d}</div>
        ))}
        {days.map((blocks, i) =>
          blocks.map((b, j) => {
            const note = ko ? b.noteKo : b.note;
            const teacher = ko ? b.teacherKo : b.teacher;
            const full = b.seats ? b.seats.enrolled >= b.seats.capacity : false;
            return (
              <div
                className="lit-class"
                key={`${i}-${b.id}`}
                style={{ gridColumn: i + 1, gridRow: j + 2, borderLeftColor: LEVEL_COLORS[b.accent] || LEVEL_COLORS.neutral }}
              >
                <div className="lit-c-title">
                  {ko ? b.titleKo : b.title}
                  {b.gradeBand ? <span className="lit-c-grade"> {t.grades[b.gradeBand]}</span> : null}
                  {b.isNew ? <span style={NEW_PILL}>{t.newBadge}</span> : null}
                </div>
                {teacher ? <div className="lit-c-teacher">{teacher}</div> : null}
                {note ? <div className="lit-c-note">{note}</div> : null}
                {b.times.map((time, k) => (
                  <div className="lit-c-time" key={k}>{time}</div>
                ))}
                {/* Group classes only: a 1:1 entry has no class size to promise. */}
                {b.max ? <div className="lit-c-max">{t.maxStudents(b.max)}</div> : null}
                {b.seats ? (
                  <div className="lit-c-seats" style={full ? { color: '#a3261a' } : undefined}>
                    {full ? t.seatsFull : t.seatsLeft(b.seats.capacity - b.seats.enrolled)}
                  </div>
                ) : null}
              </div>
            );
          }),
        )}
      </div>
    </div>
  );
}

// Faint stand-in blocks for the "Coming soon" card's backdrop: Mon–Fri, four
// a day in the level colours, so it reads as "a timetable goes here" without
// saying anything about real times. Every day has the same count because the
// blocks stretch to fill the card's height.
const SOON_GHOST = [
  ['acorn', 'sapling', 'oak', 'neutral'],
  ['sprout', 'sapling', 'acorn', 'oak'],
  ['korean', 'sprout', 'sapling', 'neutral'],
  ['sprout', 'oak', 'acorn', 'sapling'],
  ['acorn', 'oak', 'sprout', 'workshop'],
];

// Shown in place of the timetable while the office has it hidden (the
// "Hide the timetable" switch in the class catalog). The four level icons grow
// from acorn to oak across the top.
function ComingSoon({ t, term }) {
  const grow = ['acorn', 'sprout', 'sapling', 'oak'];
  return (
    <div className="lit-soon">
      <div className="lit-soon-ghost" aria-hidden="true">
        {SOON_GHOST.map((col, i) => (
          <div className="lit-soon-col" key={i}>
            <div className="lit-soon-head" />
            {col.map((lv, j) => (
              <div className="lit-soon-block" key={j} style={{ borderLeftColor: LEVEL_COLORS[lv] }}>
                <span />
                <span />
              </div>
            ))}
          </div>
        ))}
      </div>
      <div className="lit-soon-card">
        <div className="lit-soon-icons" aria-hidden="true">
          {grow.map((k, i) => {
            const Icon = LEVEL_ICONS[k];
            return (
              <Fragment key={k}>
                {i > 0 ? <span className="lit-soon-dots">···</span> : null}
                <span className="lit-soon-icon" style={{ animationDelay: `${i * 0.18}s` }}>
                  <Icon size={40} />
                </span>
              </Fragment>
            );
          })}
        </div>
        <div className="lit-soon-tag">{t.soonTag}</div>
        <h3>{t.soonTitle(term)}</h3>
        <p>{t.soonBody}</p>
        <Link
          href="/contact"
          className="btn btn-secondary"
          style={{ display: 'inline-block', flex: 'none', padding: '0.65rem 1.6rem', marginTop: '1.2rem' }}
        >
          {t.soonCta}
        </Link>
      </div>
    </div>
  );
}

export default function LiteracyClient({ schedule }) {
  const [lang, setLang] = useState('en');
  // A term chosen in the class catalog, or null for the built-in WEEK sheet
  // (also when the prop is missing or the server fell back).
  const catalog = schedule?.source === 'catalog' && Array.isArray(schedule.days) ? schedule : null;
  const isCatalog = Boolean(catalog);
  // The office hid the timetable for now: a "Coming soon" card instead.
  const soon = schedule?.source === 'hidden' ? schedule : null;
  // Live enrolled/capacity per schedule slot, from Class docs linked by
  // scheduleKey (updates automatically as enrollments are added). Built-in
  // sheet only; the catalog timetable carries its own counts.
  const [seats, setSeats] = useState({});
  const t = T[lang];
  // The office's line under the timetable heading (catalog only). Korean falls
  // back to the English; nothing shows when both are blank.
  const scheduleNote = catalog ? (lang === 'ko' ? catalog.noteKo || catalog.note : catalog.note) || '' : '';

  useEffect(() => {
    if (isCatalog || soon) return;
    fetch('/api/classes/literacy-seats')
      .then((r) => r.json())
      .then((d) => setSeats(d.seats || {}))
      .catch(() => {});
  }, [isCatalog, soon]);

  return (
    <>
      <style
        dangerouslySetInnerHTML={{
          __html: `
    .lit-toggle { display: flex; justify-content: center; gap: 0.4rem; margin-bottom: 1.5rem; }
    .lit-toggle button {
        border: 1px solid #d8cdbd; background: #fff; color: #6b5b47; font-weight: 600;
        font-size: 0.88rem; padding: 0.45rem 1.3rem; border-radius: 25px; cursor: pointer;
        transition: all 0.25s ease;
    }
    .lit-toggle button.on {
        background: linear-gradient(135deg, #8b7355, #a0856b); color: #fff; border-color: transparent;
    }

    .lit-cards { display: flex; flex-direction: column; gap: 1.1rem; margin: 2rem 0 3rem; }
    .lit-card {
        background: #fff; border-radius: 14px; padding: 1.4rem 1.75rem 1.3rem;
        border-left: 6px solid var(--lit-accent); box-shadow: 0 8px 20px rgba(139,115,85,0.08);
    }
    .lit-card.green { --lit-accent: #6b7d57; --lit-accent-text: #5f7049; }
    .lit-card.tan { --lit-accent: #c4955a; --lit-accent-text: #b07a3c; }
    .lit-card h3 { color: #3a322a; margin: 0 0 0.3rem; font-size: 1.55rem; }
    .lit-card .lit-tag { color: var(--lit-accent-text); font-size: 0.78rem; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; margin-bottom: 0.65rem; }
    .lit-card p { color: #4f463c; font-size: 1rem; line-height: 1.6; margin: 0; }
    .lit-card .lit-meta {
        display: flex; flex-wrap: wrap; align-items: center; gap: 0.2rem 0.75rem; margin-top: 1rem;
        font-size: 0.78rem; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; color: #7d7368;
    }
    .lit-card .lit-meta .lit-dot { color: #b5aa9c; }
    @media (max-width: 600px) {
        .lit-card { padding: 1.2rem 1.25rem 1.1rem; }
        .lit-card h3 { font-size: 1.3rem; }
    }

    .lit-section-title { color: #4a3c28; font-size: 1.5rem; margin: 0 0 1rem; }

    .lit-table-wrap { overflow-x: auto; border-radius: 12px; box-shadow: 0 8px 20px rgba(139,115,85,0.08); margin-bottom: 3rem; }
    .lit-table { width: 100%; min-width: 780px; border-collapse: collapse; background: #fff; font-size: 0.9rem; }
    .lit-table th { background: #5d4a35; color: #fff; text-align: left; padding: 0.7rem 0.9rem; font-weight: 600; white-space: nowrap; }
    .lit-table td { padding: 0.75rem 0.9rem; border-bottom: 1px solid #f0e9df; color: #6b5b47; vertical-align: top; }
    .lit-table tr:last-child td { border-bottom: none; }
    .lit-table .lit-level { font-weight: 700; white-space: nowrap; }
    .lit-table .lit-books { font-weight: 600; color: #4a3c28; }

    .lit-legend { display: flex; flex-wrap: wrap; gap: 0.6rem 1.2rem; align-items: center; margin-bottom: 1rem; font-size: 0.85rem; color: #6b5b47; }
    .lit-legend .lit-swatch { display: inline-block; width: 12px; height: 12px; border-radius: 3px; margin-right: 0.35rem; vertical-align: -1px; }
    .lit-legend strong { color: #4a3c28; }

    .lit-week-wrap { overflow-x: auto; padding-bottom: 0.5rem; }
    .lit-week { display: grid; grid-template-columns: repeat(6, 1fr); gap: 0.5rem; min-width: 860px; }
    .lit-day-head { background: #5d4a35; color: #fff; text-align: center; font-weight: 600; font-size: 0.88rem; padding: 0.55rem 0; border-radius: 10px 10px 0 0; }
    .lit-class {
        background: #fff; border-left: 4px solid #cfc6b8; border-radius: 8px;
        padding: 0.55rem 0.65rem; box-shadow: 0 3px 10px rgba(139,115,85,0.07);
    }
    .lit-class .lit-c-title { font-weight: 700; color: #4a3c28; font-size: 0.85rem; }
    .lit-class .lit-c-grade { color: #a08430; font-size: 0.72rem; font-weight: 700; white-space: nowrap; }
    .lit-class .lit-c-note { color: #a08430; font-size: 0.74rem; font-weight: 600; margin-top: 0.05rem; }
    .lit-class .lit-c-teacher { color: #4a3c28; font-size: 0.76rem; font-weight: 600; margin-top: 0.1rem; }
    .lit-class .lit-c-time { color: #6b5b47; font-size: 0.78rem; margin-top: 0.2rem; }
    .lit-class .lit-c-max { color: #a0906f; font-size: 0.72rem; margin-top: 0.25rem; }
    .lit-class .lit-c-seats { color: #1e7a40; font-size: 0.74rem; font-weight: 700; margin-top: 0.25rem; }

    /* "Coming soon": a faint timetable behind a centred card. Both sit in the
       same grid cell, so the box is as tall as whichever is taller. */
    .lit-soon { display: grid; margin-bottom: 1rem; border-radius: 18px; overflow: hidden; }
    .lit-soon > * { grid-area: 1 / 1; }
    .lit-soon-ghost {
        display: grid; grid-template-columns: repeat(5, 1fr); gap: 0.5rem; padding: 0.25rem;
        opacity: 0.45; filter: blur(1.5px); pointer-events: none;
        -webkit-mask-image: radial-gradient(ellipse at center, rgba(0,0,0,0.35) 0%, #000 75%);
        mask-image: radial-gradient(ellipse at center, rgba(0,0,0,0.35) 0%, #000 75%);
    }
    .lit-soon-col { display: flex; flex-direction: column; gap: 0.5rem; }
    .lit-soon-head { height: 34px; background: #5d4a35; border-radius: 10px 10px 0 0; }
    .lit-soon-block {
        flex: 1 1 0; min-height: 44px;
        background: #fff; border-left: 4px solid #cfc6b8; border-radius: 8px; padding: 0.7rem 0.65rem;
        display: flex; flex-direction: column; gap: 0.45rem; box-shadow: 0 3px 10px rgba(139,115,85,0.07);
    }
    .lit-soon-block span { display: block; height: 8px; border-radius: 4px; background: #efe7dd; }
    .lit-soon-block span:first-child { width: 80%; background: #e2d6c5; }
    .lit-soon-block span:last-child { width: 50%; }
    .lit-soon-card {
        align-self: center; justify-self: center; position: relative;
        width: calc(100% - 2rem); max-width: 540px; margin: 2.5rem 1rem;
        background: rgba(255,251,245,0.97); border: 1px solid #eadfce; border-radius: 20px;
        box-shadow: 0 20px 44px rgba(139,115,85,0.18);
        padding: 2.1rem 2rem 2rem; text-align: center;
    }
    .lit-soon-icons { display: flex; align-items: flex-end; justify-content: center; gap: 0.35rem; margin-bottom: 1.1rem; }
    .lit-soon-icon { display: inline-flex; }
    .lit-soon-dots { color: #cdbfa9; font-weight: 700; letter-spacing: 0.08em; padding-bottom: 0.7rem; }
    .lit-soon-tag {
        display: inline-block; background: #f3e7d3; color: #9a6b2f; border-radius: 999px;
        padding: 0.3rem 0.85rem; font-size: 0.74rem; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase;
    }
    .lit-soon-card h3 { color: #3a322a; font-size: 1.45rem; margin: 0.8rem 0 0.5rem; }
    .lit-soon-card p { color: #6b5b47; font-size: 0.98rem; line-height: 1.65; margin: 0 auto; max-width: 430px; }
    @media (prefers-reduced-motion: no-preference) {
        .lit-soon-icon { animation: litSoonGrow 3.2s ease-in-out infinite; }
    }
    @keyframes litSoonGrow { 0%, 60%, 100% { transform: none; } 30% { transform: translateY(-4px); } }
    @media (max-width: 600px) {
        .lit-soon-card { padding: 1.6rem 1.25rem 1.5rem; margin: 1.5rem 0.75rem; width: calc(100% - 1.5rem); }
        .lit-soon-card h3 { font-size: 1.2rem; }
        .lit-soon-icons svg { width: 30px; height: 30px; }
    }
`,
        }}
      />

      <main lang={lang}>
        <div className="container">
          <div className="page-header">
            <h1>{t.heading}</h1>

            {/* Language toggle */}
            <div className="lit-toggle" role="group" aria-label="Language">
              <button type="button" aria-pressed={lang === 'en'} className={lang === 'en' ? 'on' : undefined} onClick={() => setLang('en')}>
                English
              </button>
              <button type="button" aria-pressed={lang === 'ko'} className={lang === 'ko' ? 'on' : undefined} onClick={() => setLang('ko')}>
                한국어
              </button>
            </div>

            <p style={{ textAlign: 'left', lineHeight: 1.7 }}>
              {t.introParts.before}
              <Link href="/diagnostic" style={{ color: '#8b7355', fontWeight: 700 }}>
                {t.introParts.link}
              </Link>
              {t.introParts.after}
              <strong>{t.introParts.levels}</strong>
              {t.introParts.after2}
            </p>
          </div>

          {/* Course cards */}
          <div className="lit-cards">
            {t.cards.map((c, i) => (
              <div className={`lit-card ${i % 2 === 0 ? 'green' : 'tan'}`} key={c.title}>
                <h3>{c.title}</h3>
                <div className="lit-tag">{c.tag}</div>
                <p>{c.body}</p>
                <div className="lit-meta">
                  {c.meta.map((m, k) => (
                    <Fragment key={m}>
                      {k > 0 ? <span className="lit-dot" aria-hidden="true">·</span> : null}
                      <span>{m}</span>
                    </Fragment>
                  ))}
                </div>
              </div>
            ))}
          </div>

          {/* Placement levels table */}
          <h2 className="lit-section-title">{t.tableTitle}</h2>
          <div className="lit-table-wrap">
            <table className="lit-table">
              <thead>
                <tr>
                  {t.tableHead.map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {t.levels.map((l) => (
                  <tr key={l.key}>
                    <td className="lit-level" style={LEVEL_CELL[l.key]}>{l.name}</td>
                    <td style={{ fontWeight: 700, color: '#4a3c28', whiteSpace: 'nowrap' }}>{l.grade}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>{l.reading}</td>
                    <td>{l.focus}</td>
                    <td className="lit-books">{l.books}</td>
                    <td>{l.writing}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Weekly schedule */}
          <h2 className="lit-section-title">
            {t.scheduleTitle}
            {catalog ? <span style={{ color: '#a0906f' }}> · {catalog.termLabel}</span> : null}
          </h2>
          {soon ? (
            <ComingSoon t={t} term={soon.termLabel} />
          ) : (
          <>
          {scheduleNote ? (
            <p style={{ color: '#7a6a55', fontSize: '0.95rem', margin: '-0.55rem 0 1rem' }}>{scheduleNote}</p>
          ) : null}
          <div className="lit-legend">
            <strong>{t.legendTitle}</strong>
            {t.legend.map((l) => {
              const Icon = LEVEL_ICONS[l.key];
              return (
                <span key={l.key} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                  <Icon size={20} />
                  {l.label}
                </span>
              );
            })}
          </div>
          {catalog ? (
            <CatalogWeek days={catalog.days} dayIndexes={catalog.dayIndexes} t={t} lang={lang} />
          ) : (
          <div className="lit-week-wrap">
            <div className="lit-week">
              {/* t.days runs to Sunday for the catalog grid; this sheet is Mon–Sat. */}
              {t.days.slice(0, WEEK.length).map((d, i) => (
                <div className="lit-day-head" key={d} style={{ gridColumn: i + 1, gridRow: 1 }}>{d}</div>
              ))}
              {/* Blocks are placed on an explicit grid (column = day, row = slot)
                  so the nth class of each day lines up across the week. */}
              {WEEK.map((classes, i) =>
                classes.map((c, j) => (
                  <div
                    className="lit-class"
                    key={`${i}-${j}`}
                    style={{ gridColumn: i + 1, gridRow: j + 2, borderLeftColor: LEVEL_COLORS[c.lv] }}
                  >
                    <div className="lit-c-title">
                      {c.korean ? t.koreanClass : c.title}
                      {c.level ? ` (${c.level})` : ''}
                      {c.grade ? <span className="lit-c-grade"> {t.grades[c.grade]}</span> : null}
                    </div>
                    {c.tutor ? (
                      <div className="lit-c-note">{c.semiPrivate ? t.semiPrivateNote : t.tutorNote}</div>
                    ) : null}
                    {c.times ? (
                      c.times.map((time) => (
                        <div className="lit-c-time" key={time}>{time}</div>
                      ))
                    ) : (
                      <div className="lit-c-time">{c.time}</div>
                    )}
                    {/* The published cap, then the live count. The cap is the
                        promise ("5 students max"); the count is how much of it
                        is left, and only exists once a Class doc for the term
                        does — so the cap is stated on its own until then. */}
                    {c.max ? <div className="lit-c-max">{t.maxStudents(c.max)}</div> : null}
                    {c.blocks ? <div className="lit-c-max">{t.blocksNote}</div> : null}
                    {c.classKey && seats[c.classKey] ? (
                      <div
                        className="lit-c-seats"
                        style={seats[c.classKey].enrolled >= seats[c.classKey].capacity ? { color: '#a3261a' } : undefined}
                      >
                        {seats[c.classKey].enrolled >= seats[c.classKey].capacity
                          ? t.seatsFull
                          : t.seatsLeft(seats[c.classKey].capacity - seats[c.classKey].enrolled)}
                      </div>
                    ) : null}
                  </div>
                )),
              )}
            </div>
          </div>
          )}
          </>
          )}
        </div>
      </main>
    </>
  );
}
