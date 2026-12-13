import React from 'react';

const PARTICLES = [
  { top: '12%', left: '8%', size: 2.5, delay: '0s', duration: '13s', color: 'bg-cyan-400 shadow-[0_0_8px_#22d3ee]' },
  { top: '24%', left: '22%', size: 2, delay: '2.1s', duration: '16s', color: 'bg-blue-400 shadow-[0_0_8px_#60a5fa]' },
  { top: '18%', left: '46%', size: 2.5, delay: '4.2s', duration: '14s', color: 'bg-violet-400 shadow-[0_0_8px_#a78bfa]' },
  { top: '9%', left: '68%', size: 2, delay: '1.4s', duration: '17s', color: 'bg-cyan-300 shadow-[0_0_8px_#67e8f9]' },
  { top: '28%', left: '85%', size: 3, delay: '3.3s', duration: '15s', color: 'bg-blue-400 shadow-[0_0_10px_#3b82f6]' },
  { top: '42%', left: '14%', size: 2, delay: '5.1s', duration: '18s', color: 'bg-violet-400 shadow-[0_0_8px_#8b5cf6]' },
  { top: '48%', left: '36%', size: 2.5, delay: '0.8s', duration: '15s', color: 'bg-cyan-400 shadow-[0_0_8px_#22d3ee]' },
  { top: '52%', left: '61%', size: 2, delay: '2.9s', duration: '13s', color: 'bg-blue-300 shadow-[0_0_8px_#93c5fd]' },
  { top: '45%', left: '91%', size: 2.5, delay: '6.0s', duration: '16s', color: 'bg-violet-300 shadow-[0_0_8px_#c4b5fd]' },
  { top: '66%', left: '19%', size: 3, delay: '1.7s', duration: '17s', color: 'bg-blue-400 shadow-[0_0_10px_#60a5fa]' },
  { top: '72%', left: '44%', size: 2, delay: '3.9s', duration: '14s', color: 'bg-cyan-400 shadow-[0_0_8px_#22d3ee]' },
  { top: '64%', left: '74%', size: 2.5, delay: '0.4s', duration: '16s', color: 'bg-violet-400 shadow-[0_0_8px_#a78bfa]' },
  { top: '84%', left: '11%', size: 2, delay: '4.6s', duration: '15s', color: 'bg-cyan-300 shadow-[0_0_8px_#67e8f9]' },
  { top: '88%', left: '53%', size: 2.5, delay: '2.4s', duration: '18s', color: 'bg-blue-400 shadow-[0_0_8px_#3b82f6]' },
  { top: '80%', left: '83%', size: 2, delay: '5.5s', duration: '14s', color: 'bg-violet-400 shadow-[0_0_8px_#8b5cf6]' },
];

export const NeonBackdrop: React.FC = () => {
  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none overflow-hidden z-0 dc-ambient-glow"
    >
      {/* Subtle architectural data-center grid */}
      <div className="absolute inset-0 dc-grid-bg opacity-75" />

      {/* Slowly drifting diagonal electric blue beam */}
      <div
        className="dc-beam-a absolute -top-36 -left-24 w-[58rem] h-[22rem] rounded-full blur-[110px]"
        style={{
          background:
            'linear-gradient(110deg, rgba(37, 99, 235, 0.24) 0%, rgba(34, 211, 238, 0.16) 50%, rgba(124, 58, 237, 0.08) 100%)',
        }}
      />

      {/* Slowly drifting purple & cyan counter-beam */}
      <div
        className="dc-beam-b absolute top-1/3 -right-32 w-[54rem] h-[20rem] rounded-full blur-[120px]"
        style={{
          background:
            'linear-gradient(250deg, rgba(124, 58, 237, 0.24) 0%, rgba(79, 70, 229, 0.16) 55%, rgba(6, 182, 212, 0.10) 100%)',
        }}
      />

      {/* Deep horizon cyan glow */}
      <div
        className="dc-beam-a absolute -bottom-40 left-1/4 w-[48rem] h-[16rem] rounded-full blur-[110px]"
        style={{
          animationDelay: '-8s',
          background:
            'linear-gradient(90deg, rgba(6, 182, 212, 0.14) 0%, rgba(59, 130, 246, 0.16) 50%, rgba(139, 92, 246, 0.14) 100%)',
        }}
      />

      {/* Gentle lightweight drifting particles */}
      {PARTICLES.map((p, idx) => (
        <span
          key={idx}
          className={`dc-particle absolute rounded-full ${p.color}`}
          style={{
            top: p.top,
            left: p.left,
            width: `${p.size}px`,
            height: `${p.size}px`,
            animationDelay: p.delay,
            animationDuration: p.duration,
          }}
        />
      ))}
    </div>
  );
};
