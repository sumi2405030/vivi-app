export interface PlanStep {
  order: number;
  action: string;
  description: string;
}

export interface AssistantPlan {
  id: string;
  intent: string;
  slots: Record<string, unknown>;
  steps: PlanStep[];
  requires_approval: boolean;
  risk_level: 'low' | 'medium' | 'high';
  status:
    | 'clarifying'
    | 'awaiting_approval'
    | 'executing'
    | 'completed'
    | 'failed'
    | 'rejected'
    | 'cancelled';
}

export interface InterpretResponse {
  plan: AssistantPlan;
  reply_text: string;
  question?: string;
}

export interface ChatEntry {
  id: string;
  sender: 'user' | 'vivi';
  text: string;
}

export interface TaskItem {
  id: number;
  title: string;
  completed: boolean;
  due_date: string | null;
  created_at: string;
  updated_at: string;
}

export interface MemoItem {
  id: number;
  title: string | null;
  content: string;
  created_at: string;
  updated_at: string;
}

export interface EventItem {
  id: number;
  title: string;
  start_at: string;
  end_at: string;
  description: string | null;
  created_at: string;
  updated_at: string;
}

export interface ActionLogItem {
  id: number;
  plan_id: string | null;
  intent: string;
  status: 'completed' | 'failed' | 'rejected';
  summary: string;
  created_at: string;
}

export type DecisionOutcome = 'approved' | 'rejected' | 'cancelled';

export interface DecisionItem {
  id: number;
  plan_id: string | null;
  title: string;
  outcome: DecisionOutcome;
  reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface KptDraft {
  period: {
    from: string;
    to: string;
  };
  source_count: number;
  keep: string[];
  problem: string[];
  try: string[];
  message: string;
}

export interface ExecutePlanResponse {
  plan: AssistantPlan;
  result: {
    resource: 'tasks' | 'memos' | 'events';
    item_id: number;
  } | null;
  reply_text: string;
}

export interface WeatherData {
  city: string;
  query_city: string;
  temperature_c: number;
  weather_code: number;
  condition_text: string;
  observed_at: string;
  cached: boolean;
}

export interface MorningBriefingSummary {
  todayEventCount: number;
  nextTodayEventTitle: string | null;
  pendingTaskCount: number;
  totalTaskCount: number;
}
