import { TaskList } from './TaskList';
export const dynamic = 'force-dynamic';
export default function AllTasks() { return <TaskList mine={false} />; }
