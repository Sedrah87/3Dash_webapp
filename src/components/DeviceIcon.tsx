import { icons } from 'lucide-react';

/** Icons offered in the editor. `RobotVacuum` is drawn here, the rest comes from Lucide. */
export const DEVICE_ICONS = [
  'RobotVacuum', 'Plug', 'Power', 'WashingMachine', 'Utensils', 'Coffee', 'Refrigerator', 'Printer', 'Fan', 'Wind',
  'Heater', 'Thermometer', 'Droplets', 'Lamp', 'Lightbulb', 'Tv', 'Speaker', 'Monitor', 'Laptop', 'Server',
  'Router', 'Camera', 'Lock', 'DoorOpen', 'Blinds', 'Car', 'PawPrint', 'Trash2', 'Play', 'Sparkles',
];

export default function DeviceIcon({ name, size = 15 }: { name: string; size?: number }) {
  if (name === 'RobotVacuum') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="10" />
        <path d="M3.5 7.5h17" />
        <circle cx="12" cy="14" r="2.5" />
      </svg>
    );
  }
  const Icon = icons[name as keyof typeof icons] ?? icons.CircleDot;
  return <Icon size={size} />;
}
