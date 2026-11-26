import { useState } from "react";
import { send } from "./api";
import type { Period } from "../../shared/types";
type Message = {
  role: "user" | "assistant";
  content: string;
  sources?: { page: string; label: string }[];
};
export function Assistant({
  organization,
  project,
  period,
  scenario,
  range,
  navigate,
}: {
  organization: string;
  project: string;
  period: Period;
  scenario: string;
  range?: { from: string; to: string };
  navigate: (page: string) => void;
}) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function ask(value: string) {
    if (busy || !value.trim()) return;
    setBusy(true);
    setError("");
    try {
      const result = await send<{
        answer: string;
        sources: Message["sources"];
        limitation: string;
      }>("/api/assistant", {
        ...range,
        question: value,
        organization,
        project,
        period,
        scenario,
        history: messages.slice(-8).map(({ role, content }) => ({
          role,
          content: content.slice(0, 6000),
        })),
      });
      setMessages((m) => [
        ...m,
        { role: "user", content: value },
        { role: "assistant", content: result.answer, sources: result.sources },
      ]);
      setQuestion("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось получить ответ.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="assistant-chat">
      <p className="muted">
        Вопросы по текущим фильтрам:{" "}
        {range
          ? `${range.from} — ${range.to}`
          : period === "year"
            ? "январь–ноябрь 2026"
            : period.toUpperCase() + " 2026"}
        . Организация: {organization === "all" ? "все" : organization}; объект:{" "}
        {project === "all" ? "все" : project}; сценарий: {scenario}. Только
        просмотр.
      </p>
      {!messages.length && (
        <>
          <p>Помогу разобраться в прибыли, начислениях и движении денег.</p>
          <div className="assistant-examples">
            {[
              "Какая прибыль за выбранный период?",
              "Чем платежи отличаются от расходов?",
              "Где добавить документ факта?",
            ].map((text) => (
              <button
                className="btn"
                key={text}
                disabled={busy}
                onClick={() => {
                  setQuestion(text);
                  void ask(text);
                }}
              >
                {text}
              </button>
            ))}
          </div>
        </>
      )}
      <div
        className="assistant-messages"
        role="log"
        aria-label="Переписка с помощником"
        aria-live="polite"
      >
        {messages.map((m, i) => (
          <article key={i} className={"assistant-message " + m.role}>
            <strong>{m.role === "user" ? "Вы" : "Помощник"}</strong>
            <p>{m.content}</p>
            {m.sources && (
              <nav aria-label="Источники ответа">
                {m.sources.map((source) => (
                  <button
                    className="btn"
                    key={source.page}
                    onClick={() => navigate(source.page)}
                  >
                    {source.label}
                  </button>
                ))}
              </nav>
            )}
          </article>
        ))}
      </div>
      {busy && (
        <p role="status">
          Изучаю отчёты… Первый ответ может занять до двух минут.
        </p>
      )}
      {error && (
        <p role="alert" className="assistant-error">
          {error}
        </p>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void ask(question);
        }}
      >
        <label htmlFor="assistant-question">Ваш вопрос</label>
        <textarea
          id="assistant-question"
          value={question}
          maxLength={2000}
          onChange={(e) => setQuestion(e.target.value)}
          rows={3}
          placeholder="Например: почему прибыль отличается от остатка на счёте?"
          disabled={busy}
        />
        <button
          className="btn primary"
          type="submit"
          disabled={busy || !question.trim()}
        >
          Задать вопрос
        </button>
      </form>
      <p className="muted">
        Демоданные, BYN, без НДС. Детализация — до 25 записей, итоги — из
        полного отчёта. Содержимое файлов недоступно. Проверяйте цифры по
        источникам.
      </p>
    </section>
  );
}
