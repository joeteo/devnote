interface TopBarProps {
  readonly vaultName: string;
}

export function TopBar({ vaultName }: TopBarProps) {
  return (
    <header className="top-bar">
      <svg width="18" height="18" viewBox="0 0 24 24" role="img" aria-label="DevNote">
        <rect width="24" height="24" rx="6" fill="currentColor" />
        <path d="M8 7h5.4L17 10.6V17H8z" fill="none" stroke="var(--panel)" strokeWidth="1.7" strokeLinejoin="round" />
        <path d="M13.4 7v3.6H17" fill="none" stroke="var(--panel)" strokeWidth="1.7" strokeLinejoin="round" />
      </svg>
      <span className="top-bar-app">DevNote</span>
      <span className="top-bar-divider">/</span>
      <span className="top-bar-vault">{vaultName}</span>
    </header>
  );
}
