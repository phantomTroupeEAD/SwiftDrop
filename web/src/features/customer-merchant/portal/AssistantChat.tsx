import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Calculator,
  Check,
  Compass,
  Copy,
  ExternalLink,
  LifeBuoy,
  Loader2,
  MapPin,
  Maximize2,
  Minimize2,
  Package,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Square,
  X,
  Zap,
} from 'lucide-react';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { Label } from '@/shared/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/shared/components/ui/popover';
import { Textarea } from '@/shared/components/ui/textarea';
import { apiBase, errorMessage, portalRequest } from './api';

type AssistantAction = {
  action_type: string;
  label?: string;
  target_url: string;
  prefill_data?: Record<string, unknown>;
};

type ChatResponse = {
  conversation_id: string;
  reply: string;
  actions?: AssistantAction[];
};

type Turn = {
  prompt: string;
  reply: string;
  booking?: string;
  tracking?: { url: string; label: string };
  support?: { url: string; label: string };
};

type QuickActionItem = {
  id: string;
  label: string;
  hint: string;
  prompt: string;
  mode: 'send' | 'prefill';
  icon: typeof Calculator;
};

function resolveBookingLink(action: AssistantAction, role?: string): string {
  if (role === 'MERCHANT' || (action.target_url && action.target_url.includes('merchant'))) {
    return '/portal/merchants/orders';
  }
  const data = action.prefill_data;
  const params = new URLSearchParams();
  for (const key of ['pickup_postal_code', 'delivery_postal_code']) {
    const code = data?.[key];
    if (typeof code === 'string' && /^\d{5}$/.test(code)) params.set(key, code);
  }
  const weight = data?.weight_kg;
  if (typeof weight === 'number' && weight >= 0.01 && weight <= 30) params.set('weight_kg', String(weight));
  for (const key of ['length_cm', 'width_cm', 'height_cm']) {
    const dimension = data?.[key];
    if (typeof dimension === 'number' && dimension >= 0.01 && dimension <= 150) params.set(key, String(dimension));
  }
  if (data?.service_type === 'EXPRESS') params.set('service_type', 'EXPRESS');
  return params.size ? `/portal/book?${params}` : '/portal/book';
}

function resolveTrackingLink(action: AssistantAction): { url: string; label: string } {
  const trackingNumber = typeof action.prefill_data?.tracking_number === 'string'
    ? action.prefill_data.tracking_number
    : '';
  const url = action.target_url || (trackingNumber ? `/track/${trackingNumber}` : '/track');
  const label = action.label || (trackingNumber ? `Track ${trackingNumber}` : 'View tracking milestone');
  return { url, label };
}

function resolveSupportLink(action: AssistantAction): { url: string; label: string } {
  return {
    url: action.target_url || '/track',
    label: action.label || 'Contact support',
  };
}

function formatToolLabel(toolName: string): string {
  switch (toolName) {
    case 'estimate_delivery_fee':
    case 'estimate_shipping_fee':
      return 'Calculating delivery tariff…';
    case 'track_parcel_status':
    case 'track_parcel':
      return 'Querying tracking milestones…';
    case 'list_active_parcels':
    case 'get_my_active_parcels':
      return 'Retrieving active parcels…';
    case 'explain_company_policies':
    case 'company_policies':
    case 'get_policies':
    case 'company_policy':
      return 'Checking shipping policies…';
    case 'lookup_postal_code':
    case 'postal_code_lookup':
    case 'get_postal_code':
    case 'search_postal_code':
      return 'Resolving postal district…';
    default:
      return 'Consulting logistics engine…';
  }
}

function FormattedMessage({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return (
    <span className="whitespace-pre-wrap break-words">
      {parts.map((part, idx) => {
        if (part.startsWith('**') && part.endsWith('**') && part.length >= 4) {
          return <strong key={idx} className="font-semibold text-foreground">{part.slice(2, -2)}</strong>;
        }
        if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) {
          return (
            <code
              key={idx}
              className="rounded-sm border border-border-subtle bg-surface-subtle px-1.5 py-0.5 font-mono text-xs tabular-nums text-foreground"
            >
              {part.slice(1, -1)}
            </code>
          );
        }
        return part;
      })}
    </span>
  );
}

function friendlyAssistantError(status?: number, code?: string, detail?: string): string {
  if (status === 429 || code === 'RATE_LIMIT_EXCEEDED') {
    return 'Too many requests right now. Please wait a moment and try again.';
  }
  if (status === 401 || status === 403 || code === 'UNAUTHORIZED') {
    return 'Please sign in to your SwiftDrop account to continue.';
  }
  if (status === 400 || status === 422 || code === 'VALIDATION_ERROR') {
    return detail || 'Please check your message and try again.';
  }
  if ((status && status >= 500) || code === 'UPSTREAM_SERVICE_UNAVAILABLE') {
    return 'The assistant is temporarily unavailable. Please try again in a moment.';
  }
  if (code === 'EMPTY_MODEL_RESPONSE') {
    return "I couldn't generate a response for that request. Please try rephrasing or try again in a moment.";
  }
  return detail || 'Something went wrong while contacting the assistant. Please try again.';
}

export function AssistantChat({
  token,
  role,
  hidden = false,
}: {
  token?: string | null;
  role?: string;
  hidden?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const launcher = useRef<HTMLButtonElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  const [draft, setDraft] = useState('');
  const [pendingPrompt, setPendingPrompt] = useState('');
  const [lastFailedPrompt, setLastFailedPrompt] = useState('');
  const [turns, setTurns] = useState<Turn[]>([]);
  const [conversation, setConversation] = useState<string>();
  const [pending, setPending] = useState(false);
  const [activeTool, setActiveTool] = useState<string | null>(null);
  const [streamingReply, setStreamingReply] = useState('');
  const [error, setError] = useState('');
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const request = useRef<AbortController>();
  const transcript = useRef<HTMLDivElement>(null);

  useEffect(() => () => request.current?.abort(), []);

  useEffect(() => {
    const element = transcript.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [turns, pending, streamingReply, activeTool, open]);

  useEffect(() => {
    if (open && !hidden) composer.current?.focus();
  }, [open, hidden]);

  useEffect(() => {
    if (hidden) return;
    function onGlobalKeyDown(event: globalThis.KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key === '/') {
        event.preventDefault();
        setOpen(prev => !prev);
      }
    }
    window.addEventListener('keydown', onGlobalKeyDown);
    return () => window.removeEventListener('keydown', onGlobalKeyDown);
  }, [hidden]);

  const isSignedIn = Boolean(token) && (role === 'CUSTOMER' || role === 'MERCHANT');

  const quickActions: QuickActionItem[] = [
    {
      id: 'quote',
      label: 'Estimate fee',
      hint: '2kg · 20×15×10 cm',
      prompt: 'Estimate shipping fee for a 2kg parcel (20x15x10 cm) from Colombo to Kandy',
      mode: 'prefill',
      icon: Calculator,
    },
    {
      id: 'track',
      label: 'Track parcel',
      hint: 'Enter tracking ID',
      prompt: 'Track parcel SD-',
      mode: 'prefill',
      icon: MapPin,
    },
    isSignedIn
      ? {
          id: 'parcels',
          label: 'My parcels',
          hint: 'Active shipments',
          prompt: 'What are my active parcels?',
          mode: 'send',
          icon: Package,
        }
      : {
          id: 'postal',
          label: 'Postal codes',
          hint: 'Find district code',
          prompt: 'What is the postal code for Kandy?',
          mode: 'send',
          icon: Compass,
        },
    {
      id: 'policies',
      label: 'Policies',
      hint: 'Rules & SLAs',
      prompt: 'What items are prohibited and what are your express delivery SLAs?',
      mode: 'send',
      icon: ShieldCheck,
    },
  ];

  const applyJsonResponse = useCallback(
    (prompt: string, response: ChatResponse) => {
      if (response.reply.startsWith('Unable to calculate shipping estimate:')) {
        setTurns(prev => [
          ...prev,
          {
            prompt,
            reply: 'I could not get a delivery estimate here. You can request a quote in the booking form.',
            booking: role === 'MERCHANT' ? '/portal/merchants/orders' : '/portal/book',
          },
        ]);
        setConversation(response.conversation_id);
        setDraft('');
        return;
      }

      const bookingAction = Array.isArray(response.actions)
        ? response.actions.find(a => a?.action_type === 'NAVIGATE_BOOKING')
        : undefined;
      const trackingAction = Array.isArray(response.actions)
        ? response.actions.find(a => a?.action_type === 'VIEW_TRACKING' || a?.action_type === 'NAVIGATE_TRACKING')
        : undefined;
      const supportAction = Array.isArray(response.actions)
        ? response.actions.find(a => a?.action_type === 'CONTACT_SUPPORT')
        : undefined;

      setTurns(prev => [
        ...prev,
        {
          prompt,
          reply: response.reply,
          booking: bookingAction ? resolveBookingLink(bookingAction, role) : undefined,
          tracking: trackingAction ? resolveTrackingLink(trackingAction) : undefined,
          support: supportAction ? resolveSupportLink(supportAction) : undefined,
        },
      ]);
      setConversation(response.conversation_id);
      setDraft('');
    },
    [role],
  );

  async function submitPrompt(rawPrompt: string) {
    const prompt = rawPrompt.trim();
    if (!prompt || request.current) return;

    const controller = new AbortController();
    request.current = controller;
    setError('');
    setLastFailedPrompt('');
    setActiveTool(null);
    setPendingPrompt(prompt);
    setDraft('');
    setPending(true);
    setStreamingReply('');

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream, application/json',
    };
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const history = turns
      .flatMap(turn => [
        ...(turn.prompt.trim() ? [{ role: 'user' as const, content: turn.prompt.trim() }] : []),
        ...(turn.reply.trim() ? [{ role: 'assistant' as const, content: turn.reply.trim() }] : []),
      ])
      .slice(-10);

    const requestBody = {
      prompt,
      conversation_id: conversation,
      ...(history.length > 0 ? { history } : {}),
    };

    try {
      let streamResponse: Response | undefined;
      try {
        streamResponse = await fetch(apiBase + '/ai/chat/stream', {
          method: 'POST',
          headers,
          body: JSON.stringify(requestBody),
          signal: controller.signal,
        });
      } catch {
        // Network or CORS error on streaming; will fall back to /ai/chat below unless aborted
        if (controller.signal.aborted) return;
      }

      if (
        streamResponse?.ok &&
        streamResponse.headers.get('content-type')?.includes('text/event-stream') &&
        streamResponse.body
      ) {
        const reader = streamResponse.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let accumulatedReply = '';
        const accumulatedActions: AssistantAction[] = [];
        let nextConvId = conversation;
        let currentEvent = 'message';

        let reading = true;
        while (reading) {
          const { done, value } = await reader.read();
          if (done) {
            reading = false;
            break;
          }
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed) {
              currentEvent = 'message';
              continue;
            }
            if (trimmed.startsWith('event:')) {
              currentEvent = trimmed.slice(6).trim();
            } else if (trimmed.startsWith('data:')) {
              const dataStr = trimmed.slice(5).trim();
              let data: Record<string, unknown> | null = null;
              try {
                data = JSON.parse(dataStr) as Record<string, unknown>;
              } catch {
                // Ignore ping or non-json framing lines
              }
              if (!data) continue;

              if (currentEvent === 'token') {
                if (typeof data.delta === 'string') {
                  accumulatedReply += data.delta;
                  setStreamingReply(accumulatedReply);
                }
              } else if (currentEvent === 'tool_start') {
                setActiveTool(formatToolLabel(typeof data.tool === 'string' ? data.tool : ''));
              } else if (currentEvent === 'tool_end') {
                setActiveTool(null);
              } else if (currentEvent === 'action_card') {
                if (typeof data.action_type === 'string' && typeof data.target_url === 'string') {
                  accumulatedActions.push(data as unknown as AssistantAction);
                }
              } else if (currentEvent === 'done') {
                if (typeof data.conversation_id === 'string') nextConvId = data.conversation_id;
              } else if (currentEvent === 'error') {
                const code = typeof data.code === 'string' ? data.code : undefined;
                const msg = typeof data.message === 'string' ? data.message : undefined;
                throw new Error(friendlyAssistantError(undefined, code, msg));
              }
            }
          }
        }

        if (!accumulatedReply.trim()) {
          throw new Error(friendlyAssistantError(undefined, 'EMPTY_MODEL_RESPONSE'));
        }

        if (accumulatedReply.startsWith('Unable to calculate shipping estimate:')) {
          setTurns(prev => [
            ...prev,
            {
              prompt,
              reply: 'I could not get a delivery estimate here. You can request a quote in the booking form.',
              booking: role === 'MERCHANT' ? '/portal/merchants/orders' : '/portal/book',
            },
          ]);
        } else {
          const bookingAction = accumulatedActions.find(a => a.action_type === 'NAVIGATE_BOOKING');
          const trackingAction = accumulatedActions.find(
            a => a.action_type === 'VIEW_TRACKING' || a.action_type === 'NAVIGATE_TRACKING',
          );
          const supportAction = accumulatedActions.find(a => a.action_type === 'CONTACT_SUPPORT');

          setTurns(prev => [
            ...prev,
            {
              prompt,
              reply: accumulatedReply,
              booking: bookingAction ? resolveBookingLink(bookingAction, role) : undefined,
              tracking: trackingAction ? resolveTrackingLink(trackingAction) : undefined,
              support: supportAction ? resolveSupportLink(supportAction) : undefined,
            },
          ]);
        }

        if (nextConvId) setConversation(nextConvId);
        setDraft('');
        return;
      }

      if (streamResponse?.ok && streamResponse.headers.get('content-type')?.includes('application/json')) {
        const jsonResponse: ChatResponse = await streamResponse.json();
        applyJsonResponse(prompt, jsonResponse);
        return;
      }

      if (streamResponse && !streamResponse.ok && ![404, 405, 501].includes(streamResponse.status)) {
        let code: string | undefined;
        let detail: string | undefined;
        try {
          const errJson = (await streamResponse.json()) as {
            error?: { code?: string; message?: string };
            detail?: string;
            message?: string;
          };
          code = errJson?.error?.code;
          detail = errJson?.error?.message || errJson?.detail || errJson?.message;
        } catch {
          // Non-JSON error body
        }
        throw new Error(friendlyAssistantError(streamResponse.status, code, detail));
      }

      const response = await portalRequest<ChatResponse>('/ai/chat', {
        method: 'POST',
        token,
        signal: controller.signal,
        allowUnwrapped: true,
        body: requestBody,
      });

      if (!response?.reply || !response.conversation_id) {
        throw new Error('Missing chat response');
      }

      applyJsonResponse(prompt, response);
    } catch (cause) {
      if (!controller.signal.aborted) {
        setError(errorMessage(cause));
        setLastFailedPrompt(prompt);
        setDraft(prev => prev || prompt);
      }
    } finally {
      request.current = undefined;
      setActiveTool(null);
      setStreamingReply('');
      setPendingPrompt('');
      if (!controller.signal.aborted) setPending(false);
    }
  }

  function send(event: FormEvent) {
    event.preventDefault();
    void submitPrompt(draft);
  }

  function stopGeneration() {
    request.current?.abort();
    request.current = undefined;
    const partial = streamingReply.trim();
    if (partial && pendingPrompt) {
      setTurns(prev => [...prev, { prompt: pendingPrompt, reply: partial }]);
    } else if (pendingPrompt) {
      setDraft(prev => prev || pendingPrompt);
    }
    setActiveTool(null);
    setStreamingReply('');
    setPendingPrompt('');
    setPending(false);
  }

  function resetConversation() {
    if (pending) stopGeneration();
    setTurns([]);
    setConversation(undefined);
    setError('');
    setLastFailedPrompt('');
    setDraft('');
    composer.current?.focus();
  }

  function runQuickAction(action: QuickActionItem) {
    setQuickOpen(false);
    if (action.mode === 'send' && !pending) {
      void submitPrompt(action.prompt);
      return;
    }
    setDraft(action.prompt);
    composer.current?.focus();
  }

  async function copyReply(index: number, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedIndex(index);
      window.setTimeout(() => {
        setCopiedIndex(current => (current === index ? null : current));
      }, 1800);
    } catch {
      // Clipboard unavailable
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      if (draft.trim() && !pending) {
        void submitPrompt(draft);
      }
    }
  }

  function close() {
    setOpen(false);
    launcher.current?.focus();
  }

  if (hidden) return null;

  const resolvedRole = role === 'MERCHANT' || role === 'CUSTOMER' ? role : 'PUBLIC';

  const roleBadgeLabel =
    role === 'MERCHANT'
      ? 'Merchant'
      : role === 'CUSTOMER'
        ? 'Customer'
        : null;

  const panelSizeClass = expanded
    ? 'sm:inset-auto sm:bottom-20 sm:right-6 sm:h-[44rem] sm:max-h-[calc(100dvh-6rem)] sm:w-[540px] sm:rounded-lg sm:border sm:border-border-strong sm:shadow-2xl sm:ring-1 sm:ring-foreground/5'
    : 'sm:inset-auto sm:bottom-20 sm:right-6 sm:h-[38rem] sm:max-h-[calc(100dvh-6rem)] sm:w-[400px] sm:rounded-lg sm:border sm:border-border-strong sm:shadow-2xl sm:ring-1 sm:ring-foreground/5';

  return (
    <>
      <Button
        ref={launcher}
        type="button"
        variant="default"
        data-role={resolvedRole}
        title="SwiftDrop Assistant (Ctrl+/)"
        className="fixed bottom-5 right-4 z-30 min-h-11 rounded-full border border-border-strong px-4 shadow-lg tp-press sm:right-6"
        aria-expanded={open}
        aria-controls={open ? 'assistant-chat' : undefined}
        data-testid="assistant-open-btn"
        onClick={() => {
          if (open) close();
          else setOpen(true);
        }}
      >
        <Sparkles className="size-4" aria-hidden="true" />
        <span>Assistant</span>
        {turns.length > 0 && !open && (
          <Badge variant="neutral" className="ml-0.5 px-1.5 py-0 text-xs tabular-nums">
            {turns.length}
          </Badge>
        )}
      </Button>

      {open && (
        <section
          id="assistant-chat"
          aria-labelledby="assistant-chat-title"
          data-testid="assistant-panel"
          data-role={resolvedRole}
          onKeyDown={event => {
            if (event.key === 'Escape') close();
          }}
          className={`fixed inset-0 z-50 flex flex-col overflow-hidden bg-surface tp-fade-up ${panelSizeClass}`}
        >
          {/* Transit Precision Topbar Header */}
          <header className="flex shrink-0 items-center justify-between gap-2 border-b border-border bg-surface-subtle px-4 py-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary-tint text-primary">
                <Sparkles className="size-4" aria-hidden="true" />
              </span>
              <div className="flex min-w-0 items-center gap-2">
                <h2 id="assistant-chat-title" className="truncate font-display text-sm font-semibold tracking-tight text-foreground leading-none">
                  SwiftDrop Assistant
                </h2>
                {roleBadgeLabel && (
                  <Badge variant="neutral" className="shrink-0 text-xs">
                    {roleBadgeLabel}
                  </Badge>
                )}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <Button
                variant="ghost"
                size="icon"
                type="button"
                className="hidden size-8 rounded-sm text-text-muted hover:text-foreground sm:inline-flex tp-press"
                aria-label={expanded ? 'Compact view' : 'Expand view'}
                title={expanded ? 'Compact view' : 'Expand view'}
                onClick={() => setExpanded(prev => !prev)}
              >
                {expanded ? <Minimize2 className="size-4" aria-hidden="true" /> : <Maximize2 className="size-4" aria-hidden="true" />}
              </Button>
              <Button
                variant="ghost"
                size="icon"
                type="button"
                className="size-8 rounded-sm text-text-muted hover:text-foreground tp-press"
                aria-label="New conversation"
                title="New conversation"
                disabled={!turns.length && !error && !pending}
                onClick={resetConversation}
              >
                <RotateCcw className="size-4" aria-hidden="true" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                type="button"
                className="size-8 rounded-sm text-text-muted hover:text-foreground tp-press"
                aria-label="Close assistant"
                title="Close (Esc)"
                onClick={close}
              >
                <X className="size-4" aria-hidden="true" />
              </Button>
            </div>
          </header>

          {/* Transcript Area */}
          <div
            ref={transcript}
            role="log"
            aria-label="Conversation"
            className="min-h-0 flex-1 space-y-3.5 overflow-y-auto overscroll-contain bg-canvas p-4"
          >
            {!turns.length && !pending && (
              <div className="space-y-3 rounded-md border border-border bg-surface p-4">
                <p className="text-sm font-medium text-foreground">How can I help?</p>

                <div className={`grid grid-cols-1 gap-2 ${expanded ? 'sm:grid-cols-2' : ''}`}>
                  {quickActions.map(action => {
                    const Icon = action.icon;
                    return (
                      <Button
                        key={action.id}
                        type="button"
                        variant="outline"
                        className="h-auto w-full min-w-0 flex-col items-start gap-0.5 whitespace-normal rounded-sm p-2.5 text-left tp-press"
                        onClick={() => runQuickAction(action)}
                      >
                        <div className="flex w-full min-w-0 items-center justify-between gap-2">
                          <span className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-foreground">
                            <Icon className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                            <span className="truncate">{action.label}</span>
                          </span>
                          <ArrowRight className="size-3 shrink-0 text-text-muted" aria-hidden="true" />
                        </div>
                        <span className="w-full text-xs font-normal text-text-muted">{action.hint}</span>
                      </Button>
                    );
                  })}
                </div>
              </div>
            )}

            {turns.map((turn, index) => (
              <div key={index} className="flex min-w-0 flex-col gap-2.5">
                {/* User Message Bubble */}
                <p className="max-w-[85%] min-w-0 self-end whitespace-pre-wrap break-words rounded-md rounded-br-sm bg-primary px-3.5 py-2.5 text-sm text-primary-foreground">
                  <span className="sr-only">You: </span>
                  {turn.prompt}
                </p>

                {/* Assistant Message Bubble */}
                <div className="max-w-[88%] min-w-0 self-start space-y-2.5 overflow-hidden rounded-md rounded-bl-sm border border-border bg-surface px-3.5 py-2.5 text-sm">
                  <p className="break-words leading-relaxed text-foreground">
                    <span className="sr-only">Assistant: </span>
                    <FormattedMessage text={turn.reply} />
                  </p>

                  {/* Grounded Action Cards */}
                  {turn.booking && (
                    <div className="mt-2 flex items-center justify-between gap-2.5 rounded-sm border border-border bg-surface-subtle p-2.5">
                      <div className="flex min-w-0 flex-1 items-center gap-2">
                        <Package className="size-4 shrink-0 text-primary" aria-hidden="true" />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-medium text-foreground">Shipment booking</p>
                          <p className="truncate text-xs text-text-muted">Prefilled tariff parameters</p>
                        </div>
                      </div>
                      <Button asChild variant="default" size="sm" className="shrink-0 rounded-sm text-xs" data-testid="ai-action-btn-book">
                        <Link to={turn.booking}>
                          <span>Continue</span>
                          <ArrowRight className="ml-1 size-3" aria-hidden="true" />
                        </Link>
                      </Button>
                    </div>
                  )}

                  {turn.tracking && (
                    <div className="mt-2 flex items-center justify-between gap-2.5 rounded-sm border border-border bg-surface-subtle p-2.5">
                      <div className="flex min-w-0 flex-1 items-center gap-2">
                        <MapPin className="size-4 shrink-0 text-primary" aria-hidden="true" />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-medium text-foreground">Tracking details</p>
                          <p className="truncate text-xs text-text-muted">Live parcel milestones</p>
                        </div>
                      </div>
                      <Button asChild variant="outline" size="sm" className="shrink-0 rounded-sm text-xs" data-testid="ai-action-btn-track">
                        <Link to={turn.tracking.url}>
                          <span>{turn.tracking.label}</span>
                          <ExternalLink className="ml-1 size-3" aria-hidden="true" />
                        </Link>
                      </Button>
                    </div>
                  )}

                  {turn.support && (
                    <div className="mt-2 flex items-center justify-between gap-2.5 rounded-sm border border-border bg-surface-subtle p-2.5">
                      <div className="flex min-w-0 flex-1 items-center gap-2">
                        <LifeBuoy className="size-4 shrink-0 text-primary" aria-hidden="true" />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-medium text-foreground">Customer support</p>
                          <p className="truncate text-xs text-text-muted">Get further assistance</p>
                        </div>
                      </div>
                      <Button asChild variant="outline" size="sm" className="shrink-0 rounded-sm text-xs">
                        <Link to={turn.support.url}>
                          <span>{turn.support.label}</span>
                          <ArrowRight className="ml-1 size-3" aria-hidden="true" />
                        </Link>
                      </Button>
                    </div>
                  )}

                  {/* Message Actions */}
                  <div className="flex items-center justify-end border-t border-border-subtle pt-1.5">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-6 gap-1 rounded-sm px-2 text-xs text-text-muted hover:text-foreground"
                      aria-label="Copy response"
                      onClick={() => void copyReply(index, turn.reply)}
                    >
                      {copiedIndex === index ? (
                        <>
                          <Check className="size-3 text-status-success-ink" aria-hidden="true" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="size-3" aria-hidden="true" />
                          <span>Copy</span>
                        </>
                      )}
                    </Button>
                  </div>
                </div>
              </div>
            ))}

            {pending && (
              <div className="flex flex-col gap-2.5">
                <p className="max-w-[85%] self-end whitespace-pre-wrap break-words rounded-md rounded-br-sm bg-primary px-3.5 py-2.5 text-sm text-primary-foreground">
                  <span className="sr-only">You: </span>
                  {pendingPrompt}
                </p>

                {activeTool && (
                  <Badge
                    variant="active"
                    className="self-start rounded-sm border border-border px-2.5 py-1 text-xs"
                    data-testid="ai-active-tool-badge"
                  >
                    <Loader2 className="mr-1.5 size-3 shrink-0 animate-spin text-primary" aria-hidden="true" />
                    <span>{activeTool}</span>
                  </Badge>
                )}

                {streamingReply ? (
                  <div className="max-w-[88%] self-start space-y-2 rounded-md rounded-bl-sm border border-border bg-surface px-3.5 py-2.5 text-sm text-foreground">
                    <p className="leading-relaxed">
                      <span className="sr-only">Assistant: </span>
                      <FormattedMessage text={streamingReply} />
                    </p>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 self-start rounded-md rounded-bl-sm border border-border bg-surface px-3.5 py-2.5 text-xs text-text-muted">
                    <Loader2 className="size-3.5 shrink-0 animate-spin text-primary" aria-hidden="true" />
                    <span>{activeTool || 'Assistant is preparing response…'}</span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Composer Footer */}
          <form onSubmit={send} className="shrink-0 space-y-2 border-t border-border bg-surface p-3">
            {error && (
              <div role="alert" className="flex items-center justify-between gap-2 rounded-sm border border-status-error-border bg-status-error-bg px-2.5 py-1.5 text-xs text-status-error-ink">
                <div className="flex min-w-0 items-center gap-2">
                  <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" />
                  <span className="break-words">{error}</span>
                </div>
                {lastFailedPrompt && !pending && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-6 shrink-0 rounded-sm px-2 text-xs text-status-error-ink hover:bg-surface"
                    onClick={() => void submitPrompt(lastFailedPrompt)}
                  >
                    Retry
                  </Button>
                )}
              </div>
            )}

            <div className="flex items-center justify-between gap-2">
              <Popover open={quickOpen} onOpenChange={setQuickOpen}>
                <PopoverTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 gap-1.5 rounded-sm px-2 text-xs text-text-muted hover:text-foreground"
                    disabled={pending}
                  >
                    <Zap className="size-3.5 text-primary" aria-hidden="true" />
                    <span>Quick actions</span>
                  </Button>
                </PopoverTrigger>
                <PopoverContent align="start" className="w-72 p-2">
                  <p className="px-2 py-1 text-xs font-medium text-text-muted">Quick actions</p>
                  <div className="mt-1 flex flex-col gap-1">
                    {quickActions.map(action => {
                      const Icon = action.icon;
                      return (
                        <Button
                          key={action.id}
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-auto w-full min-w-0 justify-start gap-2 whitespace-normal rounded-sm px-2 py-1.5 text-left"
                          onClick={() => runQuickAction(action)}
                        >
                          <Icon className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-medium text-foreground">{action.label}</p>
                            <p className="truncate text-xs font-normal text-text-muted">{action.hint}</p>
                          </div>
                        </Button>
                      );
                    })}
                  </div>
                </PopoverContent>
              </Popover>

              {draft.length > 750 && (
                <span className="text-xs tabular-nums text-text-muted">
                  {draft.length}/1000
                </span>
              )}
            </div>

            <Label htmlFor="assistant-prompt" className="sr-only">Message</Label>
            <div className="flex items-end gap-2">
              <Textarea
                ref={composer}
                id="assistant-prompt"
                data-testid="assistant-prompt-input"
                value={draft}
                rows={1}
                maxLength={1000}
                className="min-h-10 max-h-24 resize-none rounded-sm border-border text-sm placeholder:text-text-muted"
                placeholder="Ask anything…"
                onKeyDown={handleKeyDown}
                onChange={event => setDraft(event.target.value)}
                readOnly={pending}
              />
              {pending ? (
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="size-10 shrink-0 rounded-sm"
                  aria-label="Stop response"
                  title="Stop response"
                  onClick={stopGeneration}
                >
                  <Square className="size-3.5 fill-current" aria-hidden="true" />
                </Button>
              ) : (
                <Button
                  type="submit"
                  size="icon"
                  className="size-10 shrink-0 rounded-sm"
                  aria-label="Send message"
                  data-testid="assistant-send-btn"
                  disabled={!draft.trim()}
                >
                  <Send className="size-4" aria-hidden="true" />
                </Button>
              )}
            </div>
            <p className="text-center text-xs text-text-subtle">
              Enter to send · Shift+Enter for new line · Ctrl+/ to toggle
            </p>
          </form>
        </section>
      )}
    </>
  );
}
