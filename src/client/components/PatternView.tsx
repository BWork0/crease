import type { Pattern } from '../../shared/fold';

type PatternViewProps = {
  pattern: Pattern;
  palette: string[];
  cellSize: number;
};

export const PatternView = ({ pattern, palette, cellSize }: PatternViewProps) => (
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
        className="border border-black/10"
        style={{ background: palette[color] }}
      />
    ))}
  </div>
);
