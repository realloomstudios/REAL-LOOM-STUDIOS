import '../styles/screen-frame.css';

export interface ScreenFrameProps {
  readonly frameLabel: string;
  readonly previewLabel: string;
  readonly sublabel: string;
  readonly onDark?: boolean;
}

export function ScreenFrame({
  frameLabel,
  previewLabel,
  sublabel,
  onDark = false,
}: ScreenFrameProps) {
  return (
    <div className={onDark ? 'screen-frame screen-frame--on-dark' : 'screen-frame'}>
      <div className="screen-frame__chrome">
        <div className="screen-frame__dots">
          <span className="screen-frame__dot screen-frame__dot--accent" />
          <span className="screen-frame__dot" />
          <span className="screen-frame__dot" />
        </div>
        <span className="screen-frame__index">{frameLabel}</span>
      </div>
      <div className="screen-frame__viewport">
        <div className="screen-frame__corners" />
        <span className="screen-frame__label">{previewLabel}</span>
        <span className="screen-frame__sublabel">{sublabel}</span>
      </div>
    </div>
  );
}
