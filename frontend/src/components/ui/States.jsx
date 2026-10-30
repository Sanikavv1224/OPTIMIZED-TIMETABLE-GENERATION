import { Inbox } from 'lucide-react';

export function LoadingBlock({ label = 'Loading...' }) {
  return (
    <div className="center-box">
      <span className="spinner dark lg" />
      <span>{label}</span>
    </div>
  );
}

export function EmptyState({ icon: Icon = Inbox, title, children, action }) {
  return (
    <div className="center-box">
      <div className="empty-icon">
        <Icon size={24} />
      </div>
      <strong style={{ color: 'var(--navy-900)' }}>{title}</strong>
      {children && <div style={{ maxWidth: 460 }}>{children}</div>}
      {action}
    </div>
  );
}
