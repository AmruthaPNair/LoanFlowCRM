export default function StatusBadge({ value }) {
  const cls = String(value || '').toLowerCase().replace(/[^a-z]+/g,'-');
  return <span className={`badge badge-${cls}`}>{value || 'Unknown'}</span>;
}
