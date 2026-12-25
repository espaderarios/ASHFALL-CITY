interface GameLoadingScreenProps {
  progress: number;
  label: string;
  error: string;
  onRetry: () => void;
}

export function GameLoadingScreen({
  progress,
  label,
  error,
  onRetry,
}: GameLoadingScreenProps) {
  return (
    <section className="game-loading-overlay" aria-live="polite">
      <div className="launch-grain" aria-hidden="true" />
      <div className="game-loading-card">
        <h1 className="launch-logo">
          ASHFALL
          <span>CITY</span>
        </h1>
        <div
          className="launch-progress"
          role="progressbar"
          aria-label="Loading Ashfall City"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress)}
        >
          <span style={{ width: `${Math.min(100, Math.max(0, progress))}%` }} />
        </div>
        <div className="launch-loading-caption">
          <span>{label.toUpperCase()}</span>
          <span>{Math.round(progress)}%</span>
        </div>
        {error && (
          <div className="game-loading-error" role="alert">
            <p>{error}</p>
            <button
              className="menu-button menu-button--primary"
              onClick={onRetry}
            >
              RETRY LOADING
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
