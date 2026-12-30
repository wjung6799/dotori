import NotePage from '../NotePage';

export default async function NoteRoute({ params }) {
  const { id } = await params;
  return <NotePage key={id} id={id} />;
}
