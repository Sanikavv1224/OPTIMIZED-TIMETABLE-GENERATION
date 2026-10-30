import Alert from './Alert.jsx';
import Button from './Button.jsx';
import { RefreshCw } from 'lucide-react';

// Shows an error thrown by the API layer: the backend's message plus its list of
// details (validation problems, constraint violations) when it sent any.
export default function ErrorAlert({ error, title = 'Something went wrong', onRetry }) {
  if (!error) return null;
  const details = Array.isArray(error.details) ? error.details : [];
  return (
    <Alert
      type="danger"
      title={error.network ? 'Backend not reachable' : title}
      action={onRetry && <Button variant="secondary" size="sm" icon={RefreshCw} onClick={onRetry}>Retry</Button>}
    >
      <div>{error.message}</div>
      {details.length > 0 && (
        <ul>
          {details.slice(0, 8).map((d, i) => (
            <li key={i}>
              {d.field ? <strong>{d.field}: </strong> : d.type ? <strong>{d.type}: </strong> : null}
              {d.message}
            </li>
          ))}
          {details.length > 8 && <li>...and {details.length - 8} more</li>}
        </ul>
      )}
    </Alert>
  );
}
