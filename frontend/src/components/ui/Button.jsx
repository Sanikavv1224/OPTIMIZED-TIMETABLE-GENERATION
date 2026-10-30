// variant: primary | secondary | danger     size: md | sm
export default function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  icon: Icon,
  children,
  className = '',
  disabled,
  type = 'button',
  ...props
}) {
  const classes = ['btn', `btn-${variant}`, size === 'sm' ? 'btn-sm' : '', !children ? 'btn-icon' : '', className]
    .filter(Boolean)
    .join(' ');
  return (
    <button type={type} className={classes} disabled={disabled || loading} {...props}>
      {loading ? <span className={`spinner ${variant === 'primary' ? '' : 'dark'}`} /> : Icon ? <Icon size={16} /> : null}
      {children}
    </button>
  );
}
