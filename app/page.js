import Dashboard from './Dashboard';

// Rendered per request so the D-1 date limit is always today's.
export const dynamic = 'force-dynamic';
export default function Page() { return <Dashboard />; }
