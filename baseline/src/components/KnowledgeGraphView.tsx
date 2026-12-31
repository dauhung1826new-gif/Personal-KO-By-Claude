import React, { useState, useMemo } from 'react';
import {
  Network,
  Plus,
  Filter,
  Info,
  ExternalLink,
  Sparkles,
  AlertTriangle,
  AlertCircle,
  Lightbulb,
  X,
  Compass,
  Link2,
  CheckCircle2,
  ArrowRight,
  Eye,
  RotateCcw
} from 'lucide-react';
import { KnowledgeItem, KnowledgeLink, RelationshipType, DomainCategory } from '../types/index.ts';
import { StorageMutationResult } from '../storage/types.ts';

interface KnowledgeGraphViewProps {
  items: KnowledgeItem[];
  links: KnowledgeLink[];
  onOpenItem: (item: KnowledgeItem) => void;
  onAddLink: (link: KnowledgeLink) => Promise<StorageMutationResult<KnowledgeLink> | void>;
}

const DOMAIN_COLORS: Record<DomainCategory, { bg: string; border: string; text: string; fill: string }> = {
  'Tâm lý & Hành vi': { bg: 'bg-emerald-500/10', border: 'border-emerald-500', text: 'text-emerald-300', fill: '#10b981' },
  'Tư duy hệ thống & Trí tuệ': { bg: 'bg-amber-500/10', border: 'border-amber-500', text: 'text-amber-300', fill: '#f59e0b' },
  'Kinh tế & Ra quyết định': { bg: 'bg-sky-500/10', border: 'border-sky-500', text: 'text-sky-300', fill: '#0ea5e9' },
  'Công nghệ & AI': { bg: 'bg-indigo-500/10', border: 'border-indigo-500', text: 'text-indigo-300', fill: '#6366f1' },
  'Sức khỏe & Khoa học': { bg: 'bg-rose-500/10', border: 'border-rose-500', text: 'text-rose-300', fill: '#f43f5e' },
  'Giao tiếp & Đạo đức': { bg: 'bg-purple-500/10', border: 'border-purple-500', text: 'text-purple-300', fill: '#a855f7' },
  'Quản trị & Năng suất': { bg: 'bg-teal-500/10', border: 'border-teal-500', text: 'text-teal-300', fill: '#14b8a6' },
};

export const KnowledgeGraphView: React.FC<KnowledgeGraphViewProps> = ({
  items,
  links,
  onOpenItem,
  onAddLink,
}) => {
  const [selectedDomain, setSelectedDomain] = useState<string>('all');
  const [selectedLink, setSelectedLink] = useState<KnowledgeLink | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);

  // Filter items safely (handling empty list)
  const filteredItems = useMemo(() => {
    if (!items || items.length === 0) return [];
    if (selectedDomain === 'all') return items;
    return items.filter((i) => i.domain === selectedDomain);
  }, [items, selectedDomain]);

  // Knowledge Silos detection: items with zero links
  const siloItems = useMemo(() => {
    if (!items || items.length === 0) return [];
    const linkedIds = new Set<string>();
    (links || []).forEach((l) => {
      if (l.sourceId) linkedIds.add(l.sourceId);
      if (l.targetId) linkedIds.add(l.targetId);
    });
    return items.filter((i) => !linkedIds.has(i.id));
  }, [items, links]);

  // Compute 2D node coordinates in SVG canvas
  const nodePositions = useMemo(() => {
    const width = 800;
    const height = 500;
    const centerX = width / 2;
    const centerY = height / 2;
    const radius = Math.min(width, height) * 0.38;

    const map = new Map<string, { x: number; y: number; item: KnowledgeItem }>();
    const count = filteredItems.length;

    filteredItems.forEach((item, index) => {
      const angle = (index / (count || 1)) * 2 * Math.PI - Math.PI / 2;
      const x = centerX + radius * Math.cos(angle);
      const y = centerY + radius * Math.sin(angle);
      map.set(item.id, { x, y, item });
    });

    return map;
  }, [filteredItems]);

  // Filter valid links where both source and target exist in filtered items (safe against orphaned links)
  const activeLinks = useMemo(() => {
    if (!links || links.length === 0) return [];
    return links.filter(
      (l) => nodePositions.has(l.sourceId) && nodePositions.has(l.targetId)
    );
  }, [links, nodePositions]);

  // Find all direct links connected to the selected node (both incoming and outgoing)
  const connectedLinks = useMemo(() => {
    if (!selectedNodeId || !links) return [];
    return links.filter(
      (l) => l.sourceId === selectedNodeId || l.targetId === selectedNodeId
    );
  }, [links, selectedNodeId]);

  // Set of neighbor node IDs directly connected to the selected node
  const connectedNodeIds = useMemo(() => {
    if (!selectedNodeId) return new Set<string>();
    const set = new Set<string>();
    connectedLinks.forEach((l) => {
      if (l.sourceId === selectedNodeId) set.add(l.targetId);
      if (l.targetId === selectedNodeId) set.add(l.sourceId);
    });
    return set;
  }, [connectedLinks, selectedNodeId]);

  // Find selected item by exact ID
  const selectedNodeItem = useMemo(() => {
    if (!selectedNodeId) return null;
    return items.find((i) => i.id === selectedNodeId) || null;
  }, [items, selectedNodeId]);

  // Create custom link form state
  const [formSource, setFormSource] = useState(items[0]?.id || '');
  const [formTarget, setFormTarget] = useState(items[1]?.id || items[0]?.id || '');
  const [formType, setFormType] = useState<RelationshipType>('Nguyên lý chung - Ca cụ thể');
  const [formConceptA, setFormConceptA] = useState('');
  const [formConceptB, setFormConceptB] = useState('');
  const [formCommonality, setFormCommonality] = useState('');
  const [formWhyUseful, setFormWhyUseful] = useState('');
  const [formLimitation, setFormLimitation] = useState('');
  const [formNewInsight, setFormNewInsight] = useState('');
  const [linkFormError, setLinkFormError] = useState<string | null>(null);
  const [isSavingLink, setIsSavingLink] = useState(false);

  const handleCreateLinkSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingLink) return;
    if (formSource === formTarget) {
      setLinkFormError('Vui lòng chọn 2 tài liệu khác nhau để tạo liên kết tri thức.');
      return;
    }
    setLinkFormError(null);
    const sourceItem = items.find((i) => i.id === formSource);
    const targetItem = items.find((i) => i.id === formTarget);
    if (!sourceItem || !targetItem) return;

    const duplicateLink = links.find(
      (l) =>
        ((l.sourceId === formSource && l.targetId === formTarget) ||
          (l.sourceId === formTarget && l.targetId === formSource)) &&
        l.relationshipType === formType
    );
    if (duplicateLink) {
      setLinkFormError(
        `Liên kết kiểu "${formType}" giữa "${sourceItem.title}" và "${targetItem.title}" đã tồn tại trong bản đồ tri thức.`
      );
      return;
    }

    const newLink: KnowledgeLink = {
      id: `link-${Date.now()}`,
      sourceId: formSource,
      targetId: formTarget,
      sourceTitle: sourceItem.title,
      targetTitle: targetItem.title,
      relationshipType: formType,
      conceptA: formConceptA.trim() || sourceItem.title,
      conceptB: formConceptB.trim() || targetItem.title,
      commonality: formCommonality.trim() || 'Mối liên kết ý nghĩa giữa hai trường kiến thức.',
      whyUseful: formWhyUseful.trim() || 'Giúp mở rộng góc nhìn và tăng khả năng áp dụng linh hoạt.',
      limitation: formLimitation.trim() || 'Cần xem xét bối cảnh cụ thể của từng lĩnh vực.',
      newInsightOrQuestion: formNewInsight.trim() || 'Làm sao để kết hợp hai nguyên tắc này hiệu quả?',
      isHypothesis: false,
    };

    setIsSavingLink(true);
    try {
      const addResult = await onAddLink(newLink);
      if (addResult && !addResult.success) {
        setLinkFormError(addResult.error || 'Không thể lưu liên kết tri thức.');
        return;
      }

      setShowCreateModal(false);
      setLinkFormError(null);
      setSelectedLink(newLink);
    } catch (err: any) {
      setLinkFormError(err?.message || 'Lỗi khi lưu liên kết tri thức.');
    } finally {
      setIsSavingLink(false);
    }
  };

  const handleDeselect = () => {
    setSelectedNodeId(null);
    setSelectedLink(null);
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-16">
      {/* Header and Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <div className="flex items-center space-x-2">
            <Network className="w-5 h-5 text-purple-400" />
            <h1 className="text-xl sm:text-2xl font-extrabold text-white">Bản Đồ Liên Kết Tri Thức</h1>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Không lưu kiến thức cô lập. Khám phá các mối liên hệ đa ngành và mô hình tư duy chung.
          </p>
        </div>

        <div className="flex items-center space-x-2 flex-wrap gap-y-2">
          {/* Domain Filter */}
          <div className="flex items-center space-x-1.5 bg-slate-900 border border-slate-800 rounded-xl px-2.5 py-1.5 text-xs">
            <Filter className="w-3.5 h-3.5 text-slate-400" />
            <select
              value={selectedDomain}
              onChange={(e) => setSelectedDomain(e.target.value)}
              className="bg-transparent text-slate-200 focus:outline-none cursor-pointer"
            >
              <option value="all">Tất cả lĩnh vực ({items.length})</option>
              {Object.keys(DOMAIN_COLORS).map((dom) => (
                <option key={dom} value={dom}>
                  {dom}
                </option>
              ))}
            </select>
          </div>

          {/* Reset / Deselect button if active */}
          {selectedNodeId && (
            <button
              onClick={handleDeselect}
              className="flex items-center space-x-1 px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium border border-slate-700 transition-all cursor-pointer"
              title="Bỏ chọn để xem toàn bộ sơ đồ"
            >
              <RotateCcw className="w-3.5 h-3.5 text-amber-400" />
              <span>Hiện tất cả</span>
            </button>
          )}

          {/* Add link button */}
          <button
            onClick={() => {
              if (items.length > 0) {
                setFormSource(selectedNodeId || items[0].id);
                setFormTarget(items[1]?.id || items[0].id);
              }
              setShowCreateModal(true);
            }}
            disabled={items.length < 2}
            className="flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white text-xs font-semibold shadow-md shadow-purple-600/20 transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Thêm liên kết</span>
          </button>
        </div>
      </div>

      {/* Knowledge Silos Banner if any isolated nodes exist */}
      {siloItems.length > 0 && (
        <div className="p-3.5 rounded-xl bg-amber-950/30 border border-amber-500/30 text-xs text-amber-200 flex items-start space-x-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <span className="font-bold text-amber-300">
              Phát hiện {siloItems.length} tài liệu chưa có liên kết (Knowledge Silos):
            </span>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {siloItems.map((si) => (
                <button
                  key={si.id}
                  onClick={() => {
                    setSelectedNodeId(si.id);
                  }}
                  className="px-2 py-0.5 rounded-md bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-500/30 text-[11px] cursor-pointer"
                >
                  🔍 Xem "{si.title.slice(0, 24)}..."
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Interactive Visual Graph Canvas (SVG) */}
      <div className="relative rounded-2xl bg-slate-950 border border-slate-800 shadow-2xl overflow-hidden p-2 min-h-[380px] sm:min-h-[520px]">
        {/* Subtle grid background */}
        <div className="absolute inset-0 bg-[radial-gradient(#334155_1px,transparent_1px)] [background-size:24px_24px] opacity-20 pointer-events-none" />

        {/* Empty state when items is empty */}
        {filteredItems.length === 0 ? (
          <div className="h-[360px] sm:h-[500px] flex flex-col items-center justify-center text-center p-6 space-y-3">
            <Network className="w-12 h-12 text-slate-700 animate-pulse" />
            <div className="text-sm font-semibold text-slate-300">
              Không có tài liệu nào trong lĩnh vực này
            </div>
            <p className="text-xs text-slate-500 max-w-sm">
              Hãy chọn "Tất cả lĩnh vực" hoặc nạp tài liệu mới để bắt đầu khám phá sơ đồ tri thức.
            </p>
          </div>
        ) : (
          <svg
            viewBox="0 0 800 500"
            className="w-full h-[360px] sm:h-[500px] select-none"
            preserveAspectRatio="xMidYMid meet"
            onClick={(e) => {
              // Clicking empty SVG canvas background deselects
              if ((e.target as HTMLElement).tagName === 'svg') {
                handleDeselect();
              }
            }}
          >
            {/* Render Link Edges */}
            {activeLinks.map((link) => {
              const src = nodePositions.get(link.sourceId);
              const tgt = nodePositions.get(link.targetId);
              if (!src || !tgt) return null;

              const isDirectlyConnected =
                selectedNodeId !== null &&
                (link.sourceId === selectedNodeId || link.targetId === selectedNodeId);
              const isSelectedLink = selectedLink?.id === link.id;
              const isDimmed = selectedNodeId !== null && !isDirectlyConnected;

              const midX = (src.x + tgt.x) / 2;
              const midY = (src.y + tgt.y) / 2;

              return (
                <g
                  key={link.id}
                  className="cursor-pointer group"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedLink(link);
                  }}
                  style={{
                    opacity: isDimmed ? 0.2 : 1,
                    transition: 'opacity 0.25s ease',
                  }}
                >
                  {/* Invisible wide hit area */}
                  <line
                    x1={src.x}
                    y1={src.y}
                    x2={tgt.x}
                    y2={tgt.y}
                    stroke="transparent"
                    strokeWidth={22}
                  />
                  {/* Visual edge line */}
                  <line
                    x1={src.x}
                    y1={src.y}
                    x2={tgt.x}
                    y2={tgt.y}
                    stroke={
                      isSelectedLink
                        ? '#ec4899'
                        : isDirectlyConnected
                        ? '#c084fc'
                        : link.isHypothesis
                        ? '#64748b'
                        : '#7c3aed'
                    }
                    strokeWidth={isSelectedLink ? 3.5 : isDirectlyConnected ? 2.8 : 1.6}
                    strokeDasharray={link.isHypothesis ? '4,4' : undefined}
                    className="transition-all duration-200 group-hover:stroke-purple-300"
                  />
                  {/* Edge relationship badge */}
                  <g transform={`translate(${midX}, ${midY})`}>
                    <rect
                      x="-45"
                      y="-10"
                      width="90"
                      height="20"
                      rx="10"
                      fill="#0f172a"
                      stroke={
                        isSelectedLink
                          ? '#ec4899'
                          : isDirectlyConnected
                          ? '#c084fc'
                          : '#334155'
                      }
                      strokeWidth={isDirectlyConnected || isSelectedLink ? '1.5' : '1'}
                      className="group-hover:stroke-purple-400"
                    />
                    <text
                      x="0"
                      y="3"
                      textAnchor="middle"
                      fill={
                        isSelectedLink
                          ? '#f472b6'
                          : isDirectlyConnected
                          ? '#e9d5ff'
                          : '#94a3b8'
                      }
                      fontSize="9"
                      fontWeight={isDirectlyConnected ? '700' : '600'}
                      className="group-hover:fill-purple-300 font-sans"
                    >
                      {link.relationshipType.slice(0, 14)}
                    </text>
                  </g>
                </g>
              );
            })}

            {/* Render Nodes */}
            {Array.from(nodePositions.values()).map(({ x, y, item }) => {
              const isSelected = selectedNodeId === item.id;
              const isNeighbor = connectedNodeIds.has(item.id);
              const isDimmed = selectedNodeId !== null && !isSelected && !isNeighbor;
              const colors = DOMAIN_COLORS[item.domain] || DOMAIN_COLORS['Tư duy hệ thống & Trí tuệ'];

              return (
                <g
                  key={item.id}
                  transform={`translate(${x}, ${y})`}
                  className="cursor-pointer group"
                  onClick={(e) => {
                    e.stopPropagation();
                    // Toggle selection: if already selected, keep selected; if not, select
                    setSelectedNodeId(item.id);
                  }}
                  style={{
                    opacity: isDimmed ? 0.28 : 1,
                    transition: 'opacity 0.25s ease, transform 0.25s ease',
                  }}
                >
                  {/* Outer halo */}
                  <circle
                    r={isSelected ? 36 : isNeighbor ? 28 : 24}
                    fill={colors.fill}
                    fillOpacity={isSelected ? 0.35 : isNeighbor ? 0.22 : 0.12}
                    stroke={isSelected ? '#f59e0b' : isNeighbor ? '#c084fc' : colors.fill}
                    strokeWidth={isSelected ? 3 : isNeighbor ? 2 : 1}
                    className="transition-all duration-300 group-hover:fill-opacity-25"
                  />

                  {/* Core node dot */}
                  <circle
                    r={isSelected ? 12 : isNeighbor ? 10 : 8.5}
                    fill={isSelected ? '#f59e0b' : colors.fill}
                    className="transition-transform group-hover:scale-125"
                  />

                  {/* Node Label Text */}
                  <text
                    x="0"
                    y="26"
                    textAnchor="middle"
                    fill={isSelected ? '#fbbf24' : isNeighbor ? '#f8fafc' : '#f1f5f9'}
                    fontSize={isSelected ? '12' : '10.5'}
                    fontWeight={isSelected || isNeighbor ? '800' : '600'}
                    className="pointer-events-none font-sans drop-shadow"
                  >
                    {item.title.length > 22 ? item.title.slice(0, 20) + '…' : item.title}
                  </text>
                  <text
                    x="0"
                    y="38"
                    textAnchor="middle"
                    fill={isSelected ? '#fef08a' : isNeighbor ? '#cbd5e1' : '#94a3b8'}
                    fontSize="8.5"
                    fontWeight={isSelected ? '700' : '500'}
                    className="pointer-events-none font-mono"
                  >
                    {item.domain}
                  </text>
                </g>
              );
            })}
          </svg>
        )}

        {/* Legend */}
        <div className="absolute bottom-3 left-3 bg-slate-900/90 backdrop-blur-md p-2.5 rounded-xl border border-slate-800 text-[10px] space-y-1 hidden md:block">
          <div className="font-bold text-slate-400 uppercase tracking-wider mb-1">Màu sắc lĩnh vực</div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1">
            {Object.entries(DOMAIN_COLORS).map(([dom, col]) => (
              <div key={dom} className="flex items-center space-x-1.5">
                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: col.fill }} />
                <span className="text-slate-300">{dom}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Selected Node Discovery & Inspector Card (Section 3.A, 3.B, 3.C) */}
      {selectedNodeItem && (
        <div className="rounded-2xl bg-slate-900 border border-purple-500/40 p-5 shadow-2xl space-y-4 animate-fadeIn">
          {/* Header of selected item */}
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-slate-800 pb-3.5">
            <div className="space-y-1">
              <div className="flex items-center space-x-2 flex-wrap gap-y-1">
                <span className="text-xs px-2.5 py-0.5 rounded-full bg-amber-500/10 text-amber-300 border border-amber-500/30 font-semibold">
                  {selectedNodeItem.domain}
                </span>
                <span className="text-xs text-slate-400">
                  Tác giả: <strong className="text-slate-200">{selectedNodeItem.author || 'Chưa rõ'}</strong>
                </span>
                <span className="text-slate-600 hidden sm:inline">•</span>
                <span className="text-xs text-slate-400">
                  Mục đích: <strong className="text-slate-200">{selectedNodeItem.purpose}</strong>
                </span>
              </div>
              <h2 className="text-base sm:text-lg font-bold text-white tracking-tight">
                {selectedNodeItem.title}
              </h2>
              {selectedNodeItem.level1?.singleTakeaway && (
                <p className="text-xs text-amber-200/90 italic pt-0.5">
                  "{selectedNodeItem.level1.singleTakeaway}"
                </p>
              )}
            </div>

            {/* Action buttons */}
            <div className="flex items-center space-x-2 shrink-0 self-end sm:self-auto">
              <button
                onClick={handleDeselect}
                className="flex items-center space-x-1 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold border border-slate-700 transition-all cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Bỏ chọn</span>
              </button>
              <button
                onClick={() => onOpenItem(selectedNodeItem)}
                className="flex items-center space-x-1.5 px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs shadow-md shadow-amber-500/20 transition-all cursor-pointer"
              >
                <span>Đọc tài liệu này</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Directly Connected Documents Section (KG-03) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-1.5 text-xs font-bold text-purple-300 uppercase tracking-wider">
                <Link2 className="w-3.5 h-3.5 text-purple-400" />
                <span>Mối liên kết trực tiếp ({connectedLinks.length})</span>
              </div>
              <button
                onClick={() => {
                  setFormSource(selectedNodeItem.id);
                  setFormTarget(items.find((i) => i.id !== selectedNodeItem.id)?.id || selectedNodeItem.id);
                  setShowCreateModal(true);
                }}
                className="text-[11px] text-purple-400 hover:text-purple-300 flex items-center space-x-1 cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                <span>Thêm liên kết mới</span>
              </button>
            </div>

            {connectedLinks.length === 0 ? (
              <div className="p-4 rounded-xl bg-slate-950/60 border border-dashed border-slate-800 text-xs text-slate-400 text-center space-y-2">
                <p>Tài liệu này hiện chưa có mối liên kết tri thức nào trong hệ thống.</p>
                <button
                  onClick={() => {
                    setFormSource(selectedNodeItem.id);
                    setFormTarget(items.find((i) => i.id !== selectedNodeItem.id)?.id || selectedNodeItem.id);
                    setShowCreateModal(true);
                  }}
                  className="px-3 py-1 rounded-lg bg-purple-600/20 hover:bg-purple-600/30 text-purple-300 border border-purple-500/30 text-xs font-medium cursor-pointer"
                >
                  + Tạo liên kết cho tài liệu này
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {connectedLinks.map((link) => {
                  const isSource = link.sourceId === selectedNodeItem.id;
                  const otherId = isSource ? link.targetId : link.sourceId;
                  const otherItem = items.find((i) => i.id === otherId);
                  const otherTitle = otherItem?.title || (isSource ? link.targetTitle : link.sourceTitle);

                  return (
                    <div
                      key={link.id}
                      className="p-3.5 rounded-xl bg-slate-950 border border-slate-800/80 hover:border-purple-500/40 space-y-2 transition-all"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-purple-500/10 text-purple-300 border border-purple-500/20">
                          {link.relationshipType}
                        </span>
                        <span className="text-[10px] text-slate-500 font-mono">
                          {isSource ? '→ Liên kết tới' : '← Nhận từ'}
                        </span>
                      </div>

                      <div className="font-bold text-xs text-white line-clamp-1">
                        {otherTitle}
                      </div>

                      <p className="text-[11px] text-slate-300 line-clamp-2 leading-relaxed">
                        {link.commonality}
                      </p>

                      <div className="text-[10px] text-slate-400 font-mono">
                        {link.conceptA} ↔ {link.conceptB}
                      </div>

                      <div className="flex items-center justify-between pt-1 border-t border-slate-850 text-xs">
                        <button
                          onClick={() => setSelectedLink(link)}
                          className="text-[11px] text-purple-400 hover:text-purple-300 font-medium cursor-pointer"
                        >
                          Xem thẻ 6 phần
                        </button>

                        <div className="flex items-center space-x-2">
                          <button
                            onClick={() => setSelectedNodeId(otherId)}
                            className="text-[11px] text-slate-400 hover:text-slate-200 cursor-pointer"
                            title="Chuyển tiêu điểm sơ đồ tới nút này"
                          >
                            Tiêu điểm
                          </button>
                          {otherItem && (
                            <button
                              onClick={() => onOpenItem(otherItem)}
                              className="text-[11px] text-amber-400 hover:text-amber-300 font-semibold cursor-pointer"
                            >
                              Đọc bài →
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 6-Part Knowledge Link Card Modal */}
      {selectedLink && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm overflow-y-auto">
          <div className="relative w-full max-w-2xl rounded-2xl bg-slate-900 border border-purple-500/40 p-6 shadow-2xl space-y-5 animate-scaleUp">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center space-x-2">
                <div className="p-2 rounded-xl bg-purple-500/10 text-purple-400 border border-purple-500/20">
                  <Link2 className="w-4 h-4" />
                </div>
                <div>
                  <div className="flex items-center space-x-2">
                    <span className="text-xs font-bold text-purple-400 uppercase tracking-wider">
                      Thẻ Liên Kết Tri Thức 6 Phần
                    </span>
                    {selectedLink.isHypothesis && (
                      <span className="text-[10px] px-2 py-0.2 rounded bg-amber-500/10 text-amber-300 border border-amber-500/20 font-mono">
                        Giả thuyết đề xuất
                      </span>
                    )}
                  </div>
                  <h3 className="text-sm font-semibold text-white">
                    {selectedLink.sourceTitle} ↔ {selectedLink.targetTitle}
                  </h3>
                </div>
              </div>
              <button
                onClick={() => setSelectedLink(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* 6 Parts Content */}
            <div className="space-y-3.5 text-xs">
              {/* 1 & 2: Kiến thức A & Kiến thức B */}
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
                  <div className="text-[10px] font-bold text-purple-400 uppercase">1. Khái niệm A:</div>
                  <div className="font-semibold text-slate-100">{selectedLink.conceptA}</div>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
                  <div className="text-[10px] font-bold text-purple-400 uppercase">2. Khái niệm B:</div>
                  <div className="font-semibold text-slate-100">{selectedLink.conceptB}</div>
                </div>
              </div>

              {/* 3. Điểm chung hoặc mối quan hệ */}
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
                <div className="text-[10px] font-bold text-sky-400 uppercase">
                  3. Điểm chung hoặc mối quan hệ ({selectedLink.relationshipType}):
                </div>
                <p className="text-slate-200 leading-relaxed font-medium">
                  {selectedLink.commonality}
                </p>
              </div>

              {/* 4. Vì sao liên hệ này hữu ích */}
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
                <div className="text-[10px] font-bold text-emerald-400 uppercase">
                  4. Vì sao liên hệ này hữu ích cho nhận thức & hành động?
                </div>
                <p className="text-slate-200 leading-relaxed">{selectedLink.whyUseful}</p>
              </div>

              {/* 5. Giới hạn của phép liên hệ (Tránh ngộ nhận) */}
              <div className="p-3.5 rounded-xl bg-slate-950 border border-rose-500/20 space-y-1">
                <div className="text-[10px] font-bold text-rose-400 uppercase flex items-center space-x-1">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>5. Giới hạn của phép so sánh (Không đánh đồng cơ chế):</span>
                </div>
                <p className="text-slate-300 leading-relaxed">{selectedLink.limitation}</p>
              </div>

              {/* 6. Ứng dụng hoặc câu hỏi mới sinh ra */}
              <div className="p-3.5 rounded-xl bg-purple-950/20 border border-purple-500/30 space-y-1">
                <div className="text-[10px] font-bold text-purple-300 uppercase flex items-center space-x-1">
                  <Lightbulb className="w-3.5 h-3.5 text-amber-400" />
                  <span>6. Ứng dụng thực tế hoặc câu hỏi mới sinh ra:</span>
                </div>
                <p className="text-purple-200 leading-relaxed font-serif text-xs">
                  {selectedLink.newInsightOrQuestion}
                </p>
              </div>
            </div>

            {/* Modal actions */}
            <div className="flex items-center justify-between pt-3 border-t border-slate-800 text-xs">
              <span className="text-slate-400">
                {selectedLink.isHypothesis ? 'Cần kiểm chứng thêm qua trải nghiệm' : 'Đã được chứng thực'}
              </span>
              <button
                onClick={() => setSelectedLink(null)}
                className="px-4 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold cursor-pointer"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Manual Link Creator Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm overflow-y-auto">
          <div className="relative w-full max-w-lg rounded-2xl bg-slate-900 border border-slate-800 p-6 shadow-2xl space-y-4 animate-scaleUp">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-sm font-bold text-white flex items-center space-x-2">
                <Plus className="w-4 h-4 text-purple-400" />
                <span>Tạo Liên Kết Tri Thức Mới</span>
              </h3>
              <button
                onClick={() => {
                  setShowCreateModal(false);
                  setLinkFormError(null);
                }}
                className="p-1 rounded-lg text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateLinkSubmit} className="space-y-3 text-xs">
              {linkFormError && (
                <div className="p-2.5 rounded-xl bg-rose-950/50 border border-rose-500/40 text-rose-200 text-xs flex items-start space-x-2">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span>{linkFormError}</span>
                </div>
              )}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-slate-400 mb-1 block">Tài liệu A:</label>
                  <select
                    value={formSource}
                    onChange={(e) => {
                      setFormSource(e.target.value);
                      setLinkFormError(null);
                    }}
                    className="w-full p-2 rounded-lg bg-slate-950 border border-slate-700 text-slate-200"
                  >
                    {items.map((it) => (
                      <option key={it.id} value={it.id}>
                        {it.title.slice(0, 30)}...
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-slate-400 mb-1 block">Tài liệu B:</label>
                  <select
                    value={formTarget}
                    onChange={(e) => {
                      setFormTarget(e.target.value);
                      setLinkFormError(null);
                    }}
                    className="w-full p-2 rounded-lg bg-slate-950 border border-slate-700 text-slate-200"
                  >
                    {items.map((it) => (
                      <option key={it.id} value={it.id}>
                        {it.title.slice(0, 30)}...
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="text-slate-400 mb-1 block">Loại quan hệ liên kết:</label>
                <select
                  value={formType}
                  onChange={(e) => {
                    setFormType(e.target.value as RelationshipType);
                    setLinkFormError(null);
                  }}
                  className="w-full p-2 rounded-lg bg-slate-950 border border-slate-700 text-slate-200"
                >
                  <option value="Nguyên lý chung - Ca cụ thể">Nguyên lý chung - Ca cụ thể</option>
                  <option value="Tương đồng">Tương đồng (Analogous)</option>
                  <option value="Bổ sung">Bổ sung (Complementary)</option>
                  <option value="Mâu thuẫn/Phản biện">Mâu thuẫn / Phản biện (Dialectical)</option>
                  <option value="Nhân quả">Nhân quả (Causal)</option>
                  <option value="Mô hình tư duy chung">Mô hình tư duy chung (Mental Model)</option>
                  <option value="Điều kiện biên">Điều kiện biên (Boundary Condition)</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-slate-400 mb-1 block">Khái niệm A:</label>
                  <input
                    type="text"
                    placeholder="Ví dụ: Độ trễ phản hồi"
                    value={formConceptA}
                    onChange={(e) => setFormConceptA(e.target.value)}
                    className="w-full p-2 rounded-lg bg-slate-950 border border-slate-700 text-slate-200"
                  />
                </div>
                <div>
                  <label className="text-slate-400 mb-1 block">Khái niệm B:</label>
                  <input
                    type="text"
                    placeholder="Ví dụ: Thung lũng thất vọng"
                    value={formConceptB}
                    onChange={(e) => setFormConceptB(e.target.value)}
                    className="w-full p-2 rounded-lg bg-slate-950 border border-slate-700 text-slate-200"
                  />
                </div>
              </div>

              <div>
                <label className="text-slate-400 mb-1 block">Bản chất điểm chung / Mối quan hệ:</label>
                <textarea
                  rows={2}
                  placeholder="Giải thích vì sao 2 khái niệm này liên quan mật thiết..."
                  value={formCommonality}
                  onChange={(e) => setFormCommonality(e.target.value)}
                  className="w-full p-2 rounded-lg bg-slate-950 border border-slate-700 text-slate-200"
                  required
                />
              </div>

              <div>
                <label className="text-slate-400 mb-1 block">Vì sao liên hệ này hữu ích?</label>
                <input
                  type="text"
                  placeholder="Giúp mở rộng góc nhìn và tăng lòng kiên trì..."
                  value={formWhyUseful}
                  onChange={(e) => setFormWhyUseful(e.target.value)}
                  className="w-full p-2 rounded-lg bg-slate-950 border border-slate-700 text-slate-200"
                />
              </div>

              <div>
                <label className="text-slate-400 mb-1 block">Giới hạn của phép liên hệ:</label>
                <input
                  type="text"
                  placeholder="Không đánh đồng hoàn toàn vì cấu trúc khác nhau..."
                  value={formLimitation}
                  onChange={(e) => setFormLimitation(e.target.value)}
                  className="w-full p-2 rounded-lg bg-slate-950 border border-slate-700 text-slate-200"
                />
              </div>

              <div className="flex items-center justify-end space-x-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  disabled={isSavingLink}
                  onClick={() => {
                    setShowCreateModal(false);
                    setLinkFormError(null);
                  }}
                  className="px-3 py-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer disabled:opacity-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isSavingLink}
                  className="px-4 py-2 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  {isSavingLink ? 'Đang lưu...' : 'Tạo Thẻ Liên Kết'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
