import { useState, useRef, useEffect } from 'react';
import { Calendar, Compass, MapPin, Send, User as UserIcon, X } from 'lucide-react';
import { apiFetch, errorMessage } from '../lib/apiClient';
import { eventTimeLabel } from '../lib/format';
import type { Event, Place } from '../types';

interface Message {
  role: 'user' | 'guide';
  content: string;
  events?: Event[];
  places?: Place[];
}

const EXAMPLES = ['رویداد رایگان آخر هفته', 'کنسرت زیر ۵۰۰ هزار تومان', 'کافه در تهران'];

function Result({ icon: Icon, title, detail, onClick }: { icon: typeof Calendar; title: string; detail: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="w-full flex items-center gap-3 p-2.5 rounded-xl text-right bg-gray-100 dark:bg-surface-2 hover:bg-teal-600/10 dark:hover:bg-accent/10 transition-colors">
      <Icon className="w-4 h-4 shrink-0 text-teal-600 dark:text-accent" />
      <span className="min-w-0">
        <span className="block font-bold truncate">{title}</span>
        <span className="block text-xs text-gray-500 dark:text-gray-400 truncate">{detail}</span>
      </span>
    </button>
  );
}

interface EventFinderProps {
  onClose: () => void;
  onOpenEvent: (event: Event) => void;
  onOpenPlace: (place: Place) => void;
}

export function EventFinder({ onClose, onOpenEvent, onOpenPlace }: EventFinderProps) {
  const [messages, setMessages] = useState<Message[]>([
    { role: 'guide', content: 'سلام! موضوع، شهر، روز یا بودجه را بنویسید تا میان رویدادها و مکان‌های Mevent بگردم.' }
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const send = async (text: string) => {
    const userMsg = text.trim();
    if (!userMsg || loading) return;
    setMessages(prev => [...prev, { role: 'user', content: userMsg }]);
    setInput('');
    setLoading(true);

    try {
      const res = await apiFetch('/api/finder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: userMsg })
      });
      if (!res.ok) throw new Error(await errorMessage(res, 'متاسفانه خطایی رخ داد. لطفا دوباره تلاش کنید.'));
      const { data } = await res.json();
      setMessages(prev => [...prev, { role: 'guide', content: data.reply, events: data.events, places: data.places }]);
    } catch (err) {
      setMessages(prev => [...prev, { role: 'guide', content: err instanceof Error ? err.message : 'متاسفانه خطایی رخ داد. لطفا دوباره تلاش کنید.' }]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col h-full bg-gray-100 dark:bg-surface-2 text-right" dir="rtl">
      <div className="bg-teal-600 dark:bg-accent text-white dark:text-black p-4 flex justify-between items-center shadow-md z-10 relative">
        <div className="flex items-center gap-2">
          <Compass className="w-5 h-5" />
          <h2 className="font-bold">راهنمای رویدادها</h2>
        </div>
        <button aria-label="بستن" onClick={onClose} className="p-1 hover:bg-teal-600/10 dark:hover:bg-accent/10 rounded-full transition-colors">
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.map((msg, idx) => (
          <div key={idx} className={`flex gap-2 ${msg.role === 'user' ? 'flex-row-reverse' : ''}`}>
            <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
              msg.role === 'user' ? 'bg-white/10 text-gray-700 dark:text-gray-300' : 'bg-teal-600/20 dark:bg-accent/20 text-teal-600 dark:text-accent'
            }`}>
              {msg.role === 'user' ? <UserIcon className="w-4 h-4" /> : <Compass className="w-4 h-4" />}
            </div>
            <div className={`p-3 rounded-2xl max-w-[80%] text-sm leading-relaxed ${
              msg.role === 'user' 
                ? 'bg-teal-600 dark:bg-accent text-white dark:text-black rounded-tl-none' 
                : 'bg-white/90 dark:bg-surface text-gray-800 dark:text-gray-200 border border-gray-200 dark:border-white/10 shadow-sm rounded-tr-none whitespace-pre-wrap'
            }`}>
              {msg.content}
              {(!!msg.events?.length || !!msg.places?.length) && (
                <ul className="mt-3 space-y-2">
                  {msg.events?.map((event) => (
                    <li key={`event-${event.id}`}>
                      <Result icon={Calendar} title={event.title} detail={eventTimeLabel(event)} onClick={() => onOpenEvent(event)} />
                    </li>
                  ))}
                  {msg.places?.map((place) => (
                    <li key={`place-${place.id}`}>
                      <Result icon={MapPin} title={place.name} detail={place.address ?? ''} onClick={() => onOpenPlace(place)} />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        ))}
        {messages.length === 1 && (
          <div className="flex flex-wrap gap-2 ps-10">
            {EXAMPLES.map((example) => (
              <button key={example} onClick={() => send(example)} className="px-3 py-2 rounded-full text-xs font-medium border border-teal-600/30 dark:border-accent/30 text-teal-700 dark:text-accent hover:bg-teal-600/10 dark:hover:bg-accent/10 transition-colors">
                {example}
              </button>
            ))}
          </div>
        )}
        {loading && (
          <div className="flex gap-2">
            <div className="w-8 h-8 rounded-full bg-teal-600/20 dark:bg-accent/20 text-teal-600 dark:text-accent flex items-center justify-center shrink-0">
              <Compass className="w-4 h-4" />
            </div>
            <div className="bg-white/90 dark:bg-surface p-3 rounded-2xl rounded-tr-none border border-gray-200 dark:border-white/10 shadow-sm flex items-center gap-1">
              <div className="w-2 h-2 bg-teal-600 dark:bg-accent rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
              <div className="w-2 h-2 bg-teal-600 dark:bg-accent rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
              <div className="w-2 h-2 bg-teal-600 dark:bg-accent rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      <div className="p-4 bg-white/90 dark:bg-surface border-t border-gray-200 dark:border-white/10">
        <div className="flex items-center gap-2 bg-gray-100 dark:bg-surface-2 border border-gray-300 dark:border-white/20 rounded-full px-2 py-1.5 focus-within:border-teal-600 dark:focus-within:border-accent focus-within:ring-1 focus-within:ring-teal-600 dark:focus-within:ring-accent transition-all">
          <input 
            type="text"
            aria-label="جستجو در رویدادها"
            maxLength={1000}
            className="flex-1 bg-transparent border-none outline-none px-3 text-sm"
            placeholder="مثلا: کنسرت آخر هفته در شیراز"
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && send(input)}
          />
          <button aria-label="ارسال" 
            onClick={() => send(input)}
            disabled={!input.trim() || loading}
            className="w-9 h-9 flex items-center justify-center bg-teal-600 dark:bg-accent text-white dark:text-black rounded-full hover:bg-teal-700 dark:hover:bg-accent-hover disabled:opacity-50 transition-colors"
          >
            <Send className="w-4 h-4 -ml-0.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
