import DashboardPage from '../DashboardPage';

export default async function DashboardRoute({ params }) {
  const { id } = await params;
  return <DashboardPage key={id} id={id} />;
}
