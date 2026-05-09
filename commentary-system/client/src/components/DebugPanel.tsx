import { useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Bug, ChevronDown, ChevronRight, Copy } from "lucide-react";
import { toast } from "sonner";

interface LLMDebugEntry {
  chunkIndex: number;
  systemPrompt: string;
  userPrompt: string;
  rawResponse: string;
  parsedLines: Array<{ index: number; text: string }>;
  filteredStatesCount: number;
}

interface TTSDebugEntry {
  timestamp: number;
  speaker: string;
  voice: string;
  inputPrompt: string;
  requestBody: unknown;
  responseMimeType: string;
  audioDataLength: number;
  rawResponse?: unknown;
  conversion?: string;
}

interface DebugPanelProps {
  llmDebug: LLMDebugEntry[];
  ttsDebug: TTSDebugEntry[];
}

export function DebugPanel({ llmDebug, ttsDebug }: DebugPanelProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<"llm" | "tts">("llm");
  const [expandedEntries, setExpandedEntries] = useState<Set<string>>(new Set());

  const toggleEntry = (key: string) => {
    setExpandedEntries((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const copyToClipboard = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    toast.success(`${label} copied to clipboard`);
  };

  if (llmDebug.length === 0 && ttsDebug.length === 0) return null;

  return (
    <Card className="border-dashed border-orange-200 bg-orange-50/30">
      <div
        className="flex items-center gap-2 px-4 py-3 cursor-pointer hover:bg-orange-50/50 transition-colors"
        onClick={() => setIsOpen(!isOpen)}
      >
        <Bug className="w-4 h-4 text-orange-500" />
        <span className="text-sm font-medium text-orange-700">Debug Panel</span>
        <span className="text-xs text-orange-500 ml-1">
          ({llmDebug.length} LLM call{llmDebug.length !== 1 ? "s" : ""}, {ttsDebug.length} TTS call{ttsDebug.length !== 1 ? "s" : ""})
        </span>
        <div className="flex-1" />
        {isOpen ? (
          <ChevronDown className="w-4 h-4 text-orange-400" />
        ) : (
          <ChevronRight className="w-4 h-4 text-orange-400" />
        )}
      </div>

      {isOpen && (
        <CardContent className="pt-0 pb-4">
          {/* Tab switcher */}
          <div className="flex gap-1 mb-3 border-b border-orange-200 pb-2">
            <button
              onClick={() => setActiveTab("llm")}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                activeTab === "llm"
                  ? "bg-orange-100 text-orange-800"
                  : "text-orange-500 hover:text-orange-700"
              }`}
            >
              LLM Commentary ({llmDebug.length})
            </button>
            <button
              onClick={() => setActiveTab("tts")}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                activeTab === "tts"
                  ? "bg-orange-100 text-orange-800"
                  : "text-orange-500 hover:text-orange-700"
              }`}
            >
              TTS Audio ({ttsDebug.length})
            </button>
          </div>

          {/* LLM Tab */}
          {activeTab === "llm" && (
            <div className="space-y-2 max-h-[600px] overflow-auto">
              {llmDebug.map((entry, i) => {
                const key = `llm-${i}`;
                const isExpanded = expandedEntries.has(key);
                return (
                  <div key={key} className="border border-orange-200 rounded-md bg-white">
                    <div
                      className="flex items-center gap-2 px-3 py-2 cursor-pointer hover:bg-orange-50/50"
                      onClick={() => toggleEntry(key)}
                    >
                      {isExpanded ? (
                        <ChevronDown className="w-3.5 h-3.5 text-orange-400" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5 text-orange-400" />
                      )}
                      <span className="text-xs font-mono font-medium text-orange-700">
                        Chunk {entry.chunkIndex + 1}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {entry.parsedLines.length} lines parsed from {entry.filteredStatesCount} filtered states
                      </span>
                    </div>
                    {isExpanded && (
                      <div className="px-3 pb-3 space-y-3 border-t border-orange-100">
                        {/* System Prompt */}
                        <div className="mt-2">
                          <div className="flex items-center justify-between mb-1">
                            <span className="text-[10px] font-medium uppercase tracking-wider text-orange-600">System Prompt</span>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-5 px-1.5 text-[10px] text-orange-500"
                              onClick={(e) => { e.stopPropagation(); copyToClipboard(entry.systemPrompt, "System prompt"); }}
                            >
                              <Copy className="w-2.5 h-2.5 mr-0.5" /> Copy
                            </Button>
                          </div>
                          <pre className="text-xs font-mono p-2 bg-slate-50 rounded border border-slate-200 whitespace-pre-wrap break-words max-h-24 overflow-auto">
                            {entry.systemPrompt}
                          </pre>
                        </div>

                        {/* User Prompt */}
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <span className="text-[10px] font-medium uppercase tracking-wider text-orange-600">User Prompt (Input)</span>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-5 px-1.5 text-[10px] text-orange-500"
                              onClick={(e) => { e.stopPropagation(); copyToClipboard(entry.userPrompt, "User prompt"); }}
                            >
                              <Copy className="w-2.5 h-2.5 mr-0.5" /> Copy
                            </Button>
                          </div>
                          <pre className="text-xs font-mono p-2 bg-slate-50 rounded border border-slate-200 whitespace-pre-wrap break-words max-h-64 overflow-auto">
                            {entry.userPrompt}
                          </pre>
                        </div>

                        {/* Raw Response */}
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <span className="text-[10px] font-medium uppercase tracking-wider text-orange-600">Raw Response (Output)</span>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-5 px-1.5 text-[10px] text-orange-500"
                              onClick={(e) => { e.stopPropagation(); copyToClipboard(entry.rawResponse, "Raw response"); }}
                            >
                              <Copy className="w-2.5 h-2.5 mr-0.5" /> Copy
                            </Button>
                          </div>
                          <pre className="text-xs font-mono p-2 bg-green-50 rounded border border-green-200 whitespace-pre-wrap break-words max-h-64 overflow-auto">
                            {entry.rawResponse}
                          </pre>
                        </div>

                        {/* Parsed Lines */}
                        <div>
                          <span className="text-[10px] font-medium uppercase tracking-wider text-orange-600">Parsed Lines</span>
                          <div className="mt-1 space-y-0.5">
                            {entry.parsedLines.map((line) => (
                              <div key={line.index} className="text-xs font-mono flex gap-2">
                                <span className="text-orange-500 font-bold w-4">[{line.index}]</span>
                                <span className="text-slate-700">{line.text}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* TTS Tab */}
          {activeTab === "tts" && (
            <div className="space-y-2 max-h-[600px] overflow-auto">
              {ttsDebug.length === 0 ? (
                <p className="text-xs text-muted-foreground italic py-4 text-center">
                  No TTS calls made yet. Click the audio button on a segment to generate.
                </p>
              ) : (
                ttsDebug.map((entry, i) => {
                  const key = `tts-${i}`;
                  const isExpanded = expandedEntries.has(key);
                  return (
                    <div key={key} className="border border-orange-200 rounded-md bg-white">
                      <div
                        className="flex items-center gap-2 px-3 py-2 cursor-pointer hover:bg-orange-50/50"
                        onClick={() => toggleEntry(key)}
                      >
                        {isExpanded ? (
                          <ChevronDown className="w-3.5 h-3.5 text-orange-400" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5 text-orange-400" />
                        )}
                        <span className="text-xs font-mono font-medium text-orange-700">
                          {entry.timestamp}s — {entry.speaker} ({entry.voice})
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {entry.responseMimeType} • {Math.round(entry.audioDataLength / 1024)}KB
                        </span>
                      </div>
                      {isExpanded && (
                        <div className="px-3 pb-3 space-y-3 border-t border-orange-100">
                          {/* TTS Input Prompt */}
                          <div className="mt-2">
                            <div className="flex items-center justify-between mb-1">
                              <span className="text-[10px] font-medium uppercase tracking-wider text-orange-600">TTS Input Prompt</span>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-5 px-1.5 text-[10px] text-orange-500"
                                onClick={(e) => { e.stopPropagation(); copyToClipboard(entry.inputPrompt, "TTS prompt"); }}
                              >
                                <Copy className="w-2.5 h-2.5 mr-0.5" /> Copy
                              </Button>
                            </div>
                            <pre className="text-xs font-mono p-2 bg-slate-50 rounded border border-slate-200 whitespace-pre-wrap break-words max-h-64 overflow-auto">
                              {entry.inputPrompt}
                            </pre>
                          </div>

                          {/* Request Body */}
                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <span className="text-[10px] font-medium uppercase tracking-wider text-orange-600">API Request Body</span>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-5 px-1.5 text-[10px] text-orange-500"
                                onClick={(e) => { e.stopPropagation(); copyToClipboard(JSON.stringify(entry.requestBody, null, 2), "Request body"); }}
                              >
                                <Copy className="w-2.5 h-2.5 mr-0.5" /> Copy
                              </Button>
                            </div>
                            <pre className="text-xs font-mono p-2 bg-blue-50 rounded border border-blue-200 whitespace-pre-wrap break-words max-h-48 overflow-auto">
                              {JSON.stringify(entry.requestBody, null, 2)}
                            </pre>
                          </div>

                          {/* Raw Response */}
                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <span className="text-[10px] font-medium uppercase tracking-wider text-orange-600">Raw Response (Output)</span>
                              {entry.rawResponse !== undefined && entry.rawResponse !== null && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-5 px-1.5 text-[10px] text-orange-500"
                                  onClick={(e) => { e.stopPropagation(); copyToClipboard(JSON.stringify(entry.rawResponse, null, 2), "TTS response"); }}
                                >
                                  <Copy className="w-2.5 h-2.5 mr-0.5" /> Copy
                                </Button>
                              )}
                            </div>
                            {entry.rawResponse ? (
                              <pre className="text-xs font-mono p-2 bg-green-50 rounded border border-green-200 whitespace-pre-wrap break-words max-h-48 overflow-auto">
                                {JSON.stringify(entry.rawResponse, null, 2)}
                              </pre>
                            ) : (
                              <div className="mt-1 text-xs font-mono space-y-0.5">
                                <div><span className="text-muted-foreground">MIME Type:</span> <span className="text-slate-700">{entry.responseMimeType}</span></div>
                                <div><span className="text-muted-foreground">Audio Data:</span> <span className="text-slate-700">{Math.round(entry.audioDataLength / 1024)} KB (base64)</span></div>
                              </div>
                            )}
                            {entry.conversion && (
                              <div className="mt-2 text-xs font-mono">
                                <span className="text-muted-foreground">Conversion:</span> <span className="text-green-700">{entry.conversion}</span>
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}
        </CardContent>
      )}
    </Card>
  );
}
