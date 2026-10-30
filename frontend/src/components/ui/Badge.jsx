// tone: default | success | warning | danger | info
export default function Badge({ tone = 'default', children }) {
  return <span className={`badge ${tone === 'default' ? '' : tone}`}>{children}</span>;
}
