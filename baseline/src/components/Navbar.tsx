import React from 'react';
import {
  Brain,
  Compass,
  BookOpen,
  Zap,
  Network,
  RotateCcw,
  Sparkles,
  Download,
  PlusCircle,
  AlertTriangle
} from 'lucide-react';
import { KnowledgeItem } from '../types/index.ts';
import { calculateCognitiveMetrics } from '../utils/storage.ts';

export type ActiveTab = 'today' | 'library' | 'actions' | 'graph' | 'review' | 'assistant';

interface NavbarProps {
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;
  items: KnowledgeItem[];
  dueCardCount: number;
  onOpenIngest: () => void;
  onOpenBackup: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  activeTab,
  setActiveTab,
  items,
  dueCardCount,
  onOpenIngest,
  onOpenBackup,
}) => {
  const metrics = calculateCognitiveMetrics(items);

  const navItems: Array<{ id: ActiveTab; label: string; icon: React.ReactNode; badge?: number }> = [
    { id: 'today', label: 'Hôm nay', icon: <Compass className="w-4 h-4" /> },
    { id: 'library', label: 'Thư viện', icon: <BookOpen className="w-4 h-4" />, badge: items.length },
    { id: 'actions', label: 'Hành động', icon: <Zap className="w-4 h-4" />, badge: metrics.practicedCount },
    { id: 'graph', label: 'Bản đồ Tri thức', icon: <Network className="w-4 h-4" /> },
    { id: 'review', label: 'Ôn tập', icon: <RotateCcw className="w-4 h-4" />, badge: dueCardCount },
    { id: 'assistant', label: 'Truy vấn AI', icon: <Sparkles className="w-4 h-4 text-amber-400" /> },
  ];

  return (
    <header className="sticky top-0 z-40 bg-slate-900/90 backdrop-blur-md border-b border-slate-800 text-slate-100">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          {/* Logo & Tagline */}
          <div className="flex items-center space-x-3 cursor-pointer" onClick={() => setActiveTab('today')}>
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-amber-500 via-orange-500 to-rose-500 flex items-center justify-center shadow-lg shadow-amber-500/20 ring-1 ring-amber-400/30">
              <Brain className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <span className="font-extrabold text-base tracking-tight text-white">Personal Knowledge OS</span>
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-400 border border-amber-500/20">
                  v1.0
                </span>
              </div>
              <p className="text-xs text-slate-400 hidden md:block">
                Đọc nhanh • Hiểu sâu • Liên kết • Nhớ lâu • Thực hành
              </p>
            </div>
          </div>

          {/* Center Navigation Tabs */}
          <nav className="hidden lg:flex items-center space-x-1 bg-slate-950/60 p-1 rounded-xl border border-slate-800/80">
            {navItems.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`flex items-center space-x-2 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                    isActive
                      ? 'bg-amber-500 text-slate-950 font-bold shadow-md shadow-amber-500/20'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                  {item.badge !== undefined && item.badge > 0 && (
                    <span
                      className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${
                        isActive
                          ? 'bg-slate-950/30 text-slate-950 font-bold'
                          : item.id === 'review'
                          ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                          : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right Action Buttons & Cognitive Health */}
          <div className="flex items-center space-x-2 sm:space-x-3">
            {/* Hoarding indicator warning */}
            {metrics.isHoardingRisk && (
              <div
                title="Cảnh báo tích trữ: Bạn đã lưu nhiều bài nhưng chưa thực hành hành động nào. Hãy thử 1 hành vi vi mô trước khi gom thêm!"
                className="hidden sm:flex items-center space-x-1 px-2.5 py-1 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs animate-pulse cursor-pointer"
                onClick={() => setActiveTab('actions')}
              >
                <AlertTriangle className="w-3.5 h-3.5 text-rose-400" />
                <span className="font-medium text-[11px]">Nên thực hành ngay</span>
              </div>
            )}

            {/* Practice ratio pill */}
            <div
              className="hidden xl:flex items-center space-x-1.5 px-2.5 py-1 rounded-lg bg-slate-800/80 border border-slate-700/60 text-xs text-slate-300"
              title="Tỷ lệ hành động: Số tài liệu đã áp dụng thực tế trên tổng tài liệu"
            >
              <Zap className="w-3.5 h-3.5 text-amber-400" />
              <span className="text-slate-400">Thực hành:</span>
              <span className="font-semibold text-amber-300">{metrics.practiceRatio}%</span>
            </div>

            {/* Ingest Button */}
            <button
              onClick={onOpenIngest}
              className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 hover:from-amber-400 hover:to-orange-400 font-semibold text-xs transition-all shadow-md shadow-amber-500/20 active:scale-95"
            >
              <PlusCircle className="w-4 h-4" />
              <span className="hidden sm:inline">Tiếp nhận mới</span>
            </button>

            {/* Backup & Export */}
            <button
              onClick={onOpenBackup}
              title="Sao lưu & Xuất dữ liệu"
              className="p-2 rounded-lg bg-slate-800/80 hover:bg-slate-700 border border-slate-700 text-slate-300 hover:text-white transition-all text-xs"
            >
              <Download className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Mobile Navigation bar */}
        <div className="flex lg:hidden overflow-x-auto py-2 border-t border-slate-800/60 space-x-1 no-scrollbar">
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`flex items-center space-x-1.5 px-2.5 py-1 rounded-md text-xs whitespace-nowrap transition-all ${
                  isActive
                    ? 'bg-amber-500 text-slate-950 font-bold'
                    : 'text-slate-400 hover:text-slate-200 bg-slate-800/40'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
                {item.badge !== undefined && item.badge > 0 && (
                  <span className="text-[10px] px-1 rounded-full bg-slate-900 text-slate-200">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </header>
  );
};
