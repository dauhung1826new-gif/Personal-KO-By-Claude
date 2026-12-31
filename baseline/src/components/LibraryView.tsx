import React, { useState, useMemo } from 'react';
import {
  BookOpen,
  Search,
  Filter,
  Trash2,
  Bookmark,
  BookmarkCheck,
  Clock,
  Compass,
  Zap,
  Tag,
  ChevronRight,
  ExternalLink,
  Plus
} from 'lucide-react';
import { KnowledgeItem, DomainCategory, UnderstandingStatus, PracticeStatus } from '../types/index.ts';
import { StorageMutationResult } from '../storage/types.ts';
import { ConfirmModal } from './ConfirmModal.tsx';

interface LibraryViewProps {
  items: KnowledgeItem[];
  onOpenItem: (item: KnowledgeItem) => void;
  onDeleteItem: (id: string) => Promise<StorageMutationResult<any> | void>;
  onToggleReferenceOnly: (id: string) => Promise<StorageMutationResult<any> | void>;
  onOpenIngest: () => void;
}

export const LibraryView: React.FC<LibraryViewProps> = ({
  items,
  onOpenItem,
  onDeleteItem,
  onToggleReferenceOnly,
  onOpenIngest,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDomain, setSelectedDomain] = useState<string>('all');
  const [selectedUnderstanding, setSelectedUnderstanding] = useState<string>('all');
  const [selectedPractice, setSelectedPractice] = useState<string>('all');
  const [pendingDeleteItem, setPendingDeleteItem] = useState<KnowledgeItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      // Search matching: title, author, singleTakeaway, coreSummary, tags, action
      const query = searchQuery.toLowerCase().trim();
      if (query) {
        const titleMatch = item.title.toLowerCase().includes(query);
        const authorMatch = (item.author || '').toLowerCase().includes(query);
        const takeawayMatch = (item.level1.singleTakeaway || '').toLowerCase().includes(query);
        const tagsMatch = (item.tags || []).some((t) => t.toLowerCase().includes(query));
        const actionMatch = (item.actionPlan.concreteAction || '').toLowerCase().includes(query);
        const triggerMatch = (item.actionPlan.triggerSituation || '').toLowerCase().includes(query);

        if (!titleMatch && !authorMatch && !takeawayMatch && !tagsMatch && !actionMatch && !triggerMatch) {
          return false;
        }
      }

      if (selectedDomain !== 'all' && item.domain !== selectedDomain) return false;
      if (selectedUnderstanding !== 'all' && item.understandingStatus !== selectedUnderstanding) return false;
      if (selectedPractice !== 'all' && item.actionPlan.practiceStatus !== selectedPractice) return false;

      return true;
    });
  }, [items, searchQuery, selectedDomain, selectedUnderstanding, selectedPractice]);

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-16">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <div className="flex items-center space-x-2">
            <BookOpen className="w-5 h-5 text-amber-400" />
            <h1 className="text-xl sm:text-2xl font-extrabold text-white">
              Kho Tri Thức Cá Nhân
            </h1>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Tổng cộng {items.length} tài liệu đã tinh luyện. Tìm kiếm đa chiều theo luận điểm, hành động và từ khóa.
          </p>
        </div>

        <button
          onClick={onOpenIngest}
          className="flex items-center space-x-2 px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-bold text-xs shadow-md transition-all self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Tiếp nhận bài viết mới</span>
        </button>
      </div>

      {/* Multifaceted Search & Filters */}
      <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
        {/* Search input */}
        <div className="relative">
          <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm theo tiêu đề, tác giả, ý cốt lõi, từ khóa, hành vi vi mô, tình huống kích hoạt..."
            className="w-full text-xs pl-10 pr-4 py-3 bg-slate-950 border border-slate-800 rounded-xl text-slate-200 placeholder-slate-500 focus:outline-none focus:border-amber-500"
          />
        </div>

        {/* Filter Selectors */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
          {/* Domain */}
          <div className="flex items-center space-x-1.5 bg-slate-950 px-3 py-2 rounded-xl border border-slate-800">
            <span className="text-slate-500 whitespace-nowrap">Lĩnh vực:</span>
            <select
              value={selectedDomain}
              onChange={(e) => setSelectedDomain(e.target.value)}
              className="bg-transparent text-slate-200 focus:outline-none w-full cursor-pointer"
            >
              <option value="all">Tất cả</option>
              <option value="Tâm lý & Hành vi">Tâm lý & Hành vi</option>
              <option value="Tư duy hệ thống & Trí tuệ">Tư duy hệ thống & Trí tuệ</option>
              <option value="Kinh tế & Ra quyết định">Kinh tế & Ra quyết định</option>
              <option value="Công nghệ & AI">Công nghệ & AI</option>
              <option value="Sức khỏe & Khoa học">Sức khỏe & Khoa học</option>
              <option value="Giao tiếp & Đạo đức">Giao tiếp & Đạo đức</option>
              <option value="Quản trị & Năng suất">Quản trị & Năng suất</option>
            </select>
          </div>

          {/* Understanding status */}
          <div className="flex items-center space-x-1.5 bg-slate-950 px-3 py-2 rounded-xl border border-slate-800">
            <span className="text-slate-500 whitespace-nowrap">Mức hiểu:</span>
            <select
              value={selectedUnderstanding}
              onChange={(e) => setSelectedUnderstanding(e.target.value)}
              className="bg-transparent text-slate-200 focus:outline-none w-full cursor-pointer"
            >
              <option value="all">Tất cả mức hiểu</option>
              <option value="Chưa xem">Chưa xem</option>
              <option value="Đã đọc tóm tắt">Đã đọc tóm tắt</option>
              <option value="Đã hiểu sơ bộ">Đã hiểu sơ bộ</option>
              <option value="Đã tự giải thích được">Đã tự giải thích được</option>
              <option value="Đã ôn lại">Đã ôn lại</option>
              <option value="Đã áp dụng thực tế">Đã áp dụng thực tế</option>
              <option value="Cần kiểm chứng thêm">Cần kiểm chứng thêm</option>
            </select>
          </div>

          {/* Practice status */}
          <div className="flex items-center space-x-1.5 bg-slate-950 px-3 py-2 rounded-xl border border-slate-800">
            <span className="text-slate-500 whitespace-nowrap">Thực hành:</span>
            <select
              value={selectedPractice}
              onChange={(e) => setSelectedPractice(e.target.value)}
              className="bg-transparent text-slate-200 focus:outline-none w-full cursor-pointer"
            >
              <option value="all">Tất cả trạng thái thực hành</option>
              <option value="Chưa thử">Chưa thử</option>
              <option value="Đã lên kế hoạch">Đã lên kế hoạch</option>
              <option value="Đã thử một lần">Đã thử một lần</option>
              <option value="Đang hình thành thói quen">Đang hình thành thói quen</option>
              <option value="Đã duy trì tương đối ổn định">Đã duy trì ổn định</option>
              <option value="Cần điều chỉnh">Cần điều chỉnh</option>
            </select>
          </div>
        </div>
      </div>

      {/* Items List */}
      {filteredItems.length === 0 ? (
        <div className="text-center py-16 rounded-2xl bg-slate-900 border border-slate-800 text-xs text-slate-400 space-y-3">
          <BookOpen className="w-8 h-8 text-slate-600 mx-auto" />
          <p>Không tìm thấy tài liệu nào khớp với bộ lọc hiện tại.</p>
          <button
            onClick={() => {
              setSearchQuery('');
              setSelectedDomain('all');
              setSelectedUnderstanding('all');
              setSelectedPractice('all');
            }}
            className="text-amber-400 underline font-semibold"
          >
            Đặt lại tất cả bộ lọc
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {filteredItems.map((item) => (
            <div
              key={item.id}
              onClick={() => onOpenItem(item)}
              className="group p-5 rounded-2xl bg-slate-900 border border-slate-800 hover:border-amber-500/50 transition-all cursor-pointer shadow-lg space-y-3.5"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs px-2.5 py-0.5 rounded-full bg-amber-500/10 text-amber-300 border border-amber-500/20 font-semibold">
                    {item.domain}
                  </span>
                  <span className="text-xs px-2 py-0.5 rounded bg-slate-800 text-slate-400 border border-slate-700">
                    {item.complexity}
                  </span>
                  {item.isReferenceOnly && (
                    <span className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-500 border border-slate-700">
                      Chỉ tham khảo
                    </span>
                  )}
                  <span className="text-xs text-slate-500 font-mono">
                    Nạp ngày {item.dateAdded}
                  </span>
                </div>

                <div className="flex items-center space-x-2" onClick={(e) => e.stopPropagation()}>
                  <button
                    onClick={() => onToggleReferenceOnly(item.id)}
                    title={item.isReferenceOnly ? 'Hủy đánh dấu chỉ tham khảo' : 'Đánh dấu chỉ tham khảo'}
                    className={`p-1.5 rounded-lg border text-xs transition-colors ${
                      item.isReferenceOnly
                        ? 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                        : 'bg-slate-800 text-slate-400 hover:text-slate-200 border-slate-700'
                    }`}
                  >
                    <Bookmark className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => setPendingDeleteItem(item)}
                    title="Xóa tài liệu"
                    className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 border border-slate-700 text-xs transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div>
                <h3 className="text-base font-bold text-white group-hover:text-amber-300 transition-colors">
                  {item.title}
                </h3>
                <div className="text-xs text-slate-400 mt-0.5">
                  Tác giả / Nguồn: <span className="text-slate-300">{item.author || 'Chưa xác định'}</span>
                </div>
              </div>

              {/* Takeaway */}
              {item.level1.singleTakeaway?.trim() && (
                <p className="text-xs text-slate-300 line-clamp-2 leading-relaxed bg-slate-950/60 p-3 rounded-xl border border-slate-800/80">
                  <strong className="text-amber-400">Ý cốt lõi:</strong> "{item.level1.singleTakeaway}"
                </p>
              )}

              {/* Status badges & action preview */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs">
                <div className="flex items-center space-x-2">
                  <span className="text-[11px] px-2 py-0.5 rounded bg-sky-950/40 text-sky-300 border border-sky-500/20">
                    Mức hiểu: {item.understandingStatus}
                  </span>
                  <span className="text-[11px] px-2 py-0.5 rounded bg-emerald-950/40 text-emerald-300 border border-emerald-500/20">
                    Thực hành: {item.actionPlan.practiceStatus}
                  </span>
                </div>

                <div className="flex items-center space-x-1 text-amber-400 group-hover:text-amber-300 font-semibold text-xs">
                  <span>Mở đọc & ôn tập</span>
                  <ChevronRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <ConfirmModal
        isOpen={pendingDeleteItem !== null}
        title="Xác nhận xóa tài liệu"
        message={
          pendingDeleteItem
            ? `Bạn có chắc chắn muốn xóa tài liệu "${pendingDeleteItem.title}" khỏi kho tri thức?`
            : ''
        }
        detail="Các liên kết tri thức trỏ trực tiếp tới tài liệu này cũng sẽ được gỡ bỏ. Hành động này không thể hoàn tác nếu bạn chưa sao lưu JSON."
        variant="danger"
        confirmLabel="Xóa tài liệu"
        cancelLabel="Giữ lại"
        isConfirming={isDeleting}
        onConfirm={async () => {
          if (!pendingDeleteItem || isDeleting) return;
          setIsDeleting(true);
          try {
            await onDeleteItem(pendingDeleteItem.id);
          } finally {
            setIsDeleting(false);
            setPendingDeleteItem(null);
          }
        }}
        onCancel={() => {
          if (!isDeleting) {
            setPendingDeleteItem(null);
          }
        }}
      />
    </div>
  );
};
