import React, { useState } from 'react';
import {
  Sparkles,
  Send,
  Loader2,
  BookOpen,
  HelpCircle,
  Clock,
  Compass,
  Zap,
  Lightbulb,
  ShieldCheck
} from 'lucide-react';
import { KnowledgeItem } from '../types/index.ts';
import { safeParseApiResponse } from '../utils/safeResponse.ts';

interface KnowledgeQueryAssistantProps {
  items: KnowledgeItem[];
  onOpenItem: (item: KnowledgeItem) => void;
}

interface ChatMessage {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  timestamp: string;
}

export const KnowledgeQueryAssistant: React.FC<KnowledgeQueryAssistantProps> = ({
  items,
  onOpenItem,
}) => {
  const [queryInput, setQueryInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      sender: 'assistant',
      text: `Xin chào! Tôi là Trợ lý Truy vấn Tri thức được đồng bộ hóa với kho Personal Knowledge OS của bạn (${items.length} tài liệu hiện có).

Tôi chỉ trả lời dựa trên những gì bạn đã đọc và ghi chú, phân định rõ:
• [Nguồn gốc]: Luận điểm hoặc trích dẫn từ tài liệu của bạn.
• [AI suy luận]: Mối liên hệ logic do AI mở rộng.
• [Ghi chú cá nhân]: Các nguyên tắc hành động bạn đã đặt ra.
• [Cần kiểm chứng / Khoảng trống]: Những vấn đề kho của bạn chưa có đủ bằng chứng.

Bạn có thể chọn một câu hỏi gợi ý bên dưới hoặc tự đặt bất kỳ câu hỏi nào!`,
      timestamp: 'Vừa xong',
    },
  ]);

  const quickPrompts = [
    'Nếu chỉ có 10 phút hôm nay, tôi nên đọc hoặc ôn điều gì?',
    'Hai khái niệm Độ trễ hệ thống và Thói quen vi mô liên quan nhau ra sao?',
    'Những nguyên tắc nào tôi đã lưu nhưng chưa thực hành?',
    'Tìm một tình huống trong tuần này để tôi áp dụng tư duy xác suất.',
    'Có mâu thuẫn hay sự phản biện nào giữa các tài liệu tôi đã lưu không?',
  ];

  const handleSendQuery = async (customText?: string) => {
    const textToSend = customText || queryInput.trim();
    if (!textToSend || isLoading) return;

    const userMsg: ChatMessage = {
      id: `msg-${Date.now()}`,
      sender: 'user',
      text: textToSend,
      timestamp: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, userMsg]);
    setQueryInput('');
    setIsLoading(true);

    try {
      const knowledgeContext = items.map((i) => ({
        title: i.title,
        domain: i.domain,
        mainThesis: i.level1.mainThesis,
        coreSummary: i.level2.coreSummary,
        concepts: (i.level2.conceptsAndPrinciples || []).map((cp) => cp.term),
        action: `${i.actionPlan.triggerSituation} -> ${i.actionPlan.concreteAction} (Micro: ${i.actionPlan.microVersion})`,
        quotes: (i.provenanceQuotes || []).map((q) => q.text),
      }));

      const res = await fetch('/api/query-knowledge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: textToSend,
          knowledgeContext,
        }),
      });

      const parsed = await safeParseApiResponse<{ success: boolean; answer?: string; error?: string }>(res, 'câu hỏi');
      if (!parsed.ok || !parsed.data?.success) {
        throw new Error(parsed.errorMessage || parsed.data?.error || 'Lỗi xử lý câu hỏi');
      }

      const data = parsed.data;

      const botMsg: ChatMessage = {
        id: `msg-${Date.now() + 1}`,
        sender: 'assistant',
        text: data.answer || 'Không thể tạo câu trả lời.',
        timestamp: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
      };

      setMessages((prev) => [...prev, botMsg]);
    } catch (err: any) {
      const errorMsg: ChatMessage = {
        id: `msg-${Date.now() + 2}`,
        sender: 'assistant',
        text: `Đã xảy ra lỗi: ${err.message || 'Không thể kết nối máy chủ'}. Hãy thử lại.`,
        timestamp: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
      };
      setMessages((prev) => [...prev, errorMsg]);
    } finally {
      setIsLoading(false);
    }
  };

  // Helper to highlight epistemic labels
  const renderMessageContent = (content: string) => {
    return (
      <div className="whitespace-pre-line leading-relaxed space-y-2 text-xs sm:text-sm">
        {content.split('\n').map((line, idx) => {
          if (line.includes('[Nguồn gốc]')) {
            return (
              <div key={idx} className="p-2.5 rounded-lg bg-sky-950/40 border border-sky-500/30 text-sky-200">
                <span className="font-bold text-sky-400">[Nguồn gốc]</span> {line.replace(/\[Nguồn gốc\]:?/g, '')}
              </div>
            );
          }
          if (line.includes('[AI suy luận]')) {
            return (
              <div key={idx} className="p-2.5 rounded-lg bg-purple-950/40 border border-purple-500/30 text-purple-200">
                <span className="font-bold text-purple-400">[AI suy luận]</span> {line.replace(/\[AI suy luận\]:?/g, '')}
              </div>
            );
          }
          if (line.includes('[Ghi chú cá nhân]') || line.includes('[Hành động]')) {
            return (
              <div key={idx} className="p-2.5 rounded-lg bg-emerald-950/40 border border-emerald-500/30 text-emerald-200">
                <span className="font-bold text-emerald-400">[Ghi chú / Hành động]</span> {line.replace(/\[Ghi chú cá nhân\]|\[Hành động\]:?/g, '')}
              </div>
            );
          }
          if (line.includes('[Cần kiểm chứng]') || line.includes('[Khoảng trống]')) {
            return (
              <div key={idx} className="p-2.5 rounded-lg bg-amber-950/40 border border-amber-500/30 text-amber-200">
                <span className="font-bold text-amber-400">[Cần kiểm chứng]</span> {line.replace(/\[Cần kiểm chứng\]|\[Khoảng trống\]:?/g, '')}
              </div>
            );
          }
          return <div key={idx}>{line}</div>;
        })}
      </div>
    );
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto pb-16">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <div className="flex items-center space-x-2">
            <Sparkles className="w-5 h-5 text-amber-400" />
            <h1 className="text-xl sm:text-2xl font-extrabold text-white">
              Trợ Lý Truy Vấn Tri Thức Cá Nhân
            </h1>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Hỏi đáp trực tiếp dựa trên chính kho tri thức bạn đã lưu. Tách bạch dữ kiện nguồn gốc và suy luận AI.
          </p>
        </div>

        <div className="flex items-center space-x-2 text-xs text-slate-400">
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          <span>Bảo chứng nguồn thực tế</span>
        </div>
      </div>

      {/* Suggested Quick Prompts */}
      <div className="space-y-2">
        <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider flex items-center space-x-1.5">
          <Lightbulb className="w-3.5 h-3.5 text-amber-400" />
          <span>Gợi ý câu hỏi khai phóng nhận thức:</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {quickPrompts.map((p, idx) => (
            <button
              key={idx}
              onClick={() => handleSendQuery(p)}
              className="text-xs px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-amber-300 border border-slate-800 transition-all text-left"
            >
              {p}
            </button>
          ))}
        </div>
      </div>

      {/* Chat Messages Container */}
      <div className="rounded-2xl bg-slate-950 border border-slate-800 p-4 sm:p-6 min-h-[420px] max-h-[600px] overflow-y-auto space-y-4 shadow-xl">
        {messages.map((msg) => {
          const isUser = msg.sender === 'user';
          return (
            <div
              key={msg.id}
              className={`flex ${isUser ? 'justify-end' : 'justify-start'} animate-fadeIn`}
            >
              <div
                className={`max-w-[85%] rounded-2xl p-4 sm:p-5 space-y-2 ${
                  isUser
                    ? 'bg-amber-500 text-slate-950 font-medium rounded-tr-none'
                    : 'bg-slate-900 border border-slate-800 text-slate-200 rounded-tl-none shadow-lg'
                }`}
              >
                <div className="flex items-center justify-between text-[10px] opacity-70 border-b border-current/10 pb-1">
                  <span>{isUser ? 'Bạn' : 'Personal Knowledge Assistant'}</span>
                  <span>{msg.timestamp}</span>
                </div>
                {isUser ? (
                  <div className="text-xs sm:text-sm font-semibold whitespace-pre-wrap">{msg.text}</div>
                ) : (
                  renderMessageContent(msg.text)
                )}
              </div>
            </div>
          );
        })}

        {isLoading && (
          <div className="flex justify-start">
            <div className="rounded-2xl rounded-tl-none bg-slate-900 border border-slate-800 p-4 text-xs text-amber-400 flex items-center space-x-2">
              <Loader2 className="w-4 h-4 animate-spin text-amber-400" />
              <span>Đang tra cứu kho tri thức cá nhân và tổng hợp luận cứ...</span>
            </div>
          </div>
        )}
      </div>

      {/* Query Input Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSendQuery();
        }}
        className="flex items-center space-x-2"
      >
        <input
          type="text"
          value={queryInput}
          onChange={(e) => setQueryInput(e.target.value)}
          placeholder="Hỏi về kho tri thức của bạn (ví dụ: 'Tôi đã đọc gì về...', 'So sánh...', 'Áp dụng...')..."
          className="flex-1 text-xs sm:text-sm px-4 py-3 bg-slate-900 border border-slate-800 rounded-xl text-slate-100 placeholder-slate-500 focus:outline-none focus:border-amber-500 shadow-inner"
        />
        <button
          type="submit"
          disabled={!queryInput.trim() || isLoading}
          className="flex items-center justify-center p-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold transition-all shadow-md shadow-amber-500/20 disabled:opacity-50"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
};
