import React, { useState } from 'react';
import { Bot, Send, TrendingUp, AlertTriangle, Clock } from 'lucide-react';
import type { Deal } from '../types/deal';

interface Suggestion {
  type: string;
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
}

interface AIAssistantProps {
  currentDeal: Deal | null;
}

const DEMO_SUGGESTIONS: Suggestion[] = [
  {
    type: 'closing',
    icon: TrendingUp,
    title: 'Discuss measurable ROI',
    description: 'Example guidance only. No deal analysis or AI inference has been performed.'
  },
  {
    type: 'objection',
    icon: AlertTriangle,
    title: 'Clarify the budget concern',
    description: 'Example guidance only. Validate any customer concern with the account team.'
  },
  {
    type: 'follow-up',
    icon: Clock,
    title: 'Agree on a follow-up date',
    description: 'Example guidance only. No live engagement or urgency signal is available.'
  }
];

const AIAssistant: React.FC<AIAssistantProps> = ({ currentDeal }) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const [message, setMessage] = useState('');
  const [messageStatus, setMessageStatus] = useState('');

  const sendMessage = () => {
    if (!message.trim()) return;
    setMessageStatus('AI service is not connected. Your message was not sent or stored.');
  };

  return (
    <div className={`fixed right-0 top-16 h-[calc(100vh-4rem)] bg-black/40 backdrop-blur-lg border-l border-white/20 transition-all duration-300 ${
      isExpanded ? 'w-96' : 'w-16'
    }`}>
      <button
        type="button"
        onClick={() => setIsExpanded(!isExpanded)}
        aria-label={isExpanded ? 'Collapse assistant demo' : 'Expand assistant demo'}
        aria-expanded={isExpanded}
        className="absolute -left-4 top-8 w-8 h-8 bg-blue-600 hover:bg-blue-700 rounded-full flex items-center justify-center transition-all"
      >
        <Bot className="w-4 h-4 text-white" />
      </button>

      {isExpanded && (
        <div className="h-full flex flex-col p-4">
          <div className="mb-6">
            <div className="flex items-center space-x-3 mb-2">
              <div className="w-10 h-10 bg-gradient-to-br from-blue-500 to-purple-600 rounded-lg flex items-center justify-center">
                <Bot className="w-6 h-6 text-white" />
              </div>
              <div>
                <h2 className="text-white font-bold">AI Assistant</h2>
                <p className="text-amber-300 text-xs">Demo panel · no AI provider connected</p>
              </div>
            </div>
          </div>

          <div className="mb-6 p-4 bg-white/10 rounded-lg">
            <h3 className="text-white font-semibold mb-2">Live analysis unavailable</h3>
            <p className="text-gray-300 text-sm">
              {currentDeal
                ? 'A deal is selected, but no analytics service is connected. No sentiment, engagement or closing-probability assessment has been performed.'
                : 'Select a deal and connect an authorized analytics provider before using live deal insights.'}
            </p>
          </div>

          <div className="mb-6">
            <h3 className="text-white font-semibold mb-3">Example suggestions · demo content</h3>
            <div className="space-y-3">
              {DEMO_SUGGESTIONS.map((suggestion) => {
                const Icon = suggestion.icon;
                return (
                  <div key={suggestion.type} className="p-3 bg-white/5 rounded-lg">
                    <div className="flex items-start space-x-3">
                      <div className="w-8 h-8 bg-blue-600/20 rounded-lg flex items-center justify-center flex-shrink-0">
                        <Icon className="w-4 h-4 text-blue-400" />
                      </div>
                      <div className="flex-1">
                        <h4 className="text-white font-medium text-sm mb-1">{suggestion.title}</h4>
                        <p className="text-gray-400 text-xs">{suggestion.description}</p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex-1 mb-4">
            <h3 className="text-white font-semibold mb-3">Conversation</h3>
            <p className="text-gray-400 text-sm">
              No conversation history is connected. Messages entered here are not sent or retained.
            </p>
          </div>

          <div className="flex space-x-2">
            <input
              type="text"
              value={message}
              onChange={(event) => {
                setMessage(event.target.value);
                setMessageStatus('');
              }}
              onKeyDown={(event) => event.key === 'Enter' && sendMessage()}
              aria-label="Message the demo assistant"
              placeholder="AI service not connected"
              className="flex-1 px-3 py-2 bg-white/10 border border-white/20 rounded-lg text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <button
              type="button"
              onClick={sendMessage}
              aria-label="Check assistant connection"
              className="p-2 bg-blue-600 hover:bg-blue-700 rounded-lg transition-all"
            >
              <Send className="w-4 h-4 text-white" />
            </button>
          </div>
          {messageStatus && (
            <p role="status" className="mt-2 text-amber-300 text-xs">{messageStatus}</p>
          )}
        </div>
      )}
    </div>
  );
};

export default AIAssistant;
