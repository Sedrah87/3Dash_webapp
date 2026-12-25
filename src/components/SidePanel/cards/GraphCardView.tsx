import { useRef } from 'react';
import type { GraphCard } from '../../../types';
import { useHistory } from '../../../services/useHistory';
import { useDemoMode } from '../../../contexts/DemoModeContext';
import { useSimulationMode } from '../../../contexts/SimulationModeContext';
import CardShell from './CardShell';

interface Props {
  card: GraphCard;
}

export default function GraphCardView({ card }: Props) {
  const { demoMode } = useDemoMode();
  const { simulationMode } = useSimulationMode();
  const { points, error } = useHistory(card.entityId, card.period, {
    demo: demoMode || simulationMode,
    refreshSeconds: card.refreshInterval ?? 300,
  });
  const containerRef = useRef<HTMLDivElement>(null);

  // Parse numeric values and timestamps
  const numericPoints = points
    .map(p => ({ value: parseFloat(p.state), time: new Date(p.last_changed).getTime() }))
    .filter(p => !isNaN(p.value));

  const renderGraph = () => {
    if (error) return <span className="graph-card-error">Failed to load</span>;
    if (numericPoints.length < 2) return <span className="graph-card-loading">Loading...</span>;

    const values = numericPoints.map(p => p.value);
    const times = numericPoints.map(p => p.time);
    const minVal = Math.min(...values);
    const maxVal = Math.max(...values);
    const minTime = Math.min(...times);
    const maxTime = Math.max(...times);
    const valRange = maxVal - minVal || 1;
    const timeRange = maxTime - minTime || 1;

    const padX = 40;
    const padY = 20;
    const w = 300;
    const h = 120;
    const graphW = w - padX;
    const graphH = h - padY * 2;

    const polylinePoints = numericPoints
      .map(p => {
        const x = padX + ((p.time - minTime) / timeRange) * graphW;
        const y = padY + graphH - ((p.value - minVal) / valRange) * graphH;
        return `${x},${y}`;
      })
      .join(' ');

    return (
      <svg viewBox={`0 0 ${w} ${h}`} width="100%" height="100%" preserveAspectRatio="none" ref={containerRef as never}>
        {/* Grid lines */}
        <line x1={padX} y1={padY} x2={padX} y2={h - padY} stroke="var(--border)" strokeWidth="0.5" />
        <line x1={padX} y1={h - padY} x2={w} y2={h - padY} stroke="var(--border)" strokeWidth="0.5" />
        {/* Mid grid line */}
        <line x1={padX} y1={padY + graphH / 2} x2={w} y2={padY + graphH / 2} stroke="var(--border)" strokeWidth="0.3" strokeDasharray="4 4" />

        {/* Labels */}
        <text x={padX - 4} y={padY + 4} textAnchor="end" fill="var(--muted)" fontSize="8">{maxVal.toFixed(1)}</text>
        <text x={padX - 4} y={h - padY + 4} textAnchor="end" fill="var(--muted)" fontSize="8">{minVal.toFixed(1)}</text>

        {/* Data line */}
        <polyline points={polylinePoints} fill="none" stroke="var(--accent)" strokeWidth="1.5" strokeLinejoin="round" />
      </svg>
    );
  };

  return (
    <CardShell title={card.showTitle !== false ? card.title : ''}>
      <div className="graph-card-container">
        {renderGraph()}
      </div>
    </CardShell>
  );
}
