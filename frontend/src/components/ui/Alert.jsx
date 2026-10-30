import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react';

const ICONS = { info: Info, success: CheckCircle2, warning: AlertTriangle, danger: XCircle };

// type: info | success | warning | danger
export default function Alert({ type = 'info', title, children, action }) {
  const Icon = ICONS[type] || Info;
  return (
    <div className={`alert ${type}`} role={type === 'danger' ? 'alert' : 'status'}>
      <Icon size={19} style={{ flexShrink: 0, marginTop: 1 }} />
      <div className="alert-body">
        {title && <div className="alert-title">{title}</div>}
        {children}
      </div>
      {action}
    </div>
  );
}
