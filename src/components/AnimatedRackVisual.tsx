import { Cpu, Network, Server } from 'lucide-react';

interface AnimatedRackVisualProps {
  verifiedLocationsCount: number;
}

const RACK_UNITS = [
  { id: 'U01', label: 'US-NYC Residential Blade', spec: 'AMD EPYC · NVMe Gen4 · 10 Gbps' },
  { id: 'U02', label: 'US-LAX Residential Blade', spec: 'Tier-1 Fiber · Dedicated IPv4' },
  { id: 'U03', label: 'US-CHI Residential Blade', spec: 'Isolated KVM · Low Jitter' },
  { id: 'U04', label: 'US-MIA Residential Blade', spec: 'Clean ASN · Windows & Linux' },
  { id: 'U05', label: 'US-DAL Residential Blade', spec: 'Central US Fiber Core' },
];

export function AnimatedRackVisual({ verifiedLocationsCount }: AnimatedRackVisualProps) {
  return (
    <div className="relative rounded-2xl dc-glass-elevated dc-neon-border dc-light-reflection p-5 overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-cyan-400/15 via-blue-500/14 to-transparent animate-rack-scan"
      />

      <div className="relative z-10 flex items-center justify-between border-b border-blue-900/60 pb-3.5 mb-4">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-cyan-500/20 via-blue-500/20 to-violet-500/20 border border-cyan-400/40 shadow-[0_0_16px_-4px_rgba(34,211,238,0.5)] flex items-center justify-center">
            <Server className="w-4 h-4 text-cyan-300" />
          </div>
          <div>
            <span className="text-sm font-semibold text-white block">USA Fiber Rack Topology</span>
            <span className="text-[11px] text-slate-400">Residential Bare-Metal Hypervisors</span>
          </div>
        </div>
        <span className="text-xs font-mono tabular-nums text-cyan-300 drop-shadow-[0_0_8px_rgba(34,211,238,0.45)]">
          {verifiedLocationsCount} Verified Cities
        </span>
      </div>

      <div className="relative z-10 space-y-2.5">
        {RACK_UNITS.map((unit, idx) => (
          <div
            key={unit.id}
            className="relative rounded-lg bg-[#040814]/85 border border-blue-900/70 hover:border-cyan-400/50 hover:shadow-[0_0_20px_-8px_rgba(34,211,238,0.45)] px-3.5 py-2.5 flex items-center justify-between gap-3 transition-all"
          >
            <div className="flex items-center gap-3 min-w-0">
              <span className="text-xs font-mono text-cyan-300 shrink-0">{unit.id}</span>
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-100 truncate">{unit.label}</p>
                <p className="text-[11px] text-slate-400 truncate">{unit.spec}</p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0" aria-hidden="true">
              <span
                className="h-1.5 w-7 rounded-sm bg-gradient-to-r from-cyan-400 to-blue-500 shadow-[0_0_8px_rgba(34,211,238,0.65)] animate-fiber"
                style={{ animationDelay: `${idx * 260}ms` }}
              />
              <span
                className="h-1.5 w-3.5 rounded-sm bg-violet-400 shadow-[0_0_8px_rgba(167,139,250,0.65)] animate-fiber"
                style={{ animationDelay: `${idx * 260 + 130}ms` }}
              />
            </div>
          </div>
        ))}
      </div>

      <div className="relative z-10 mt-4 pt-3.5 border-t border-blue-900/60 flex items-center justify-between text-xs text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <Cpu className="w-3.5 h-3.5 text-cyan-400" />
          Dedicated IPv4 Subnets
        </span>
        <span className="inline-flex items-center gap-1.5 font-mono text-slate-200 tabular-nums">
          <Network className="w-3.5 h-3.5 text-violet-400" />
          Manual QA Delivery
        </span>
      </div>
    </div>
  );
}
