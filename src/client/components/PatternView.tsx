import type { Pattern } from '../../shared/fold';

type PatternViewProps = {
  pattern: Pattern;
  palette: string[];
  cellSize: number;
  /** Cell borders; turn off for tiny swatches where they would drown the colors. */
  gridLines?: boolean;
};

export const PatternView = ({ pattern, palette, cellSize, gridLines = true }: PatternViewProps) => (
  <div
    className="grid paper-shadow"
    style={{
      gridTemplateColumns: `repeat(${pattern.w}, ${cellSize}px)`,
      gridAutoRows: `${cellSize}px`,
    }}
  >
    {pattern.colors.map((color, i) => (
      <div
        key={i}
        className={gridLines ? 'border border-black/10' : undefined}
        style={{ background: palette[color] }}
      />
    ))}
  </div>
);
