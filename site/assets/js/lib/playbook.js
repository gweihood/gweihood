/* COPY of gweihood-engine/src/lib/playbook.js (build.py). Edit the source, not this file. */
/* gwei-lib · the Playbook: 8 preset rules in our own words. Markets default to all 32; size 10 % of the book. */
import { normalizeRule, rulePlain } from './rules.js?v=16e2f4630c';

const P = (id, name, short, about, entry, exit) => ({ id, name, short, about, raw: { v: 1, markets: 'all', entry: { all: entry }, exit, sizePct: 10 } });
const RAW = [
  P('breakout20', 'Breakout 20', 'Buy a close above the last 20 hours’ high.',
    'When price closes above everything it did in the last 20 hours, it buys the break. Small stop, target twice as far, out within two days.',
    ['close > highest(20)'], { stopPct: 3, takePct: 6, maxHold: 48 }),
  P('breakout50', 'Breakout 50', 'Buy a close above the last 50 hours’ high.',
    'A slower breakout: it waits for a two-day high, so it trades less and gives the move more room.',
    ['close > highest(50)'], { stopPct: 4, takePct: 10, maxHold: 96 }),
  P('ema_cross', 'EMA 20/50 cross', 'Buy when the fast average crosses over the slow one.',
    'The 20-hour EMA crossing above the 50-hour EMA says the recent trend turned up. It sells on the cross back down.',
    ['ema(20) crosses above ema(50)'], { stopPct: 5, maxHold: 240, any: ['ema(20) crosses below ema(50)'] }),
  P('momentum72', '72-hour momentum', 'Buy what rose over 4% in three days and still holds its trend.',
    'Up more than 4% over 72 hours and above its 20-hour EMA: it rides the strength and leaves when the 72-hour change turns negative.',
    ['change(72) > 4', 'close > ema(20)'], { stopPct: 5, takePct: 12, maxHold: 120, any: ['change(72) < 0'] }),
  P('pullback', 'Pullback', 'In an uptrend, buy the dip when RSI falls under 35.',
    'Price above its 50-hour EMA means the trend is up; RSI under 35 means it just dipped. Sell when RSI recovers to 60. On hourly candles this pair is rare, so it trades seldom.',
    ['close > ema(50)', 'rsi(14) < 35'], { stopPct: 4, maxHold: 72, any: ['rsi(14) > 60'] }),
  P('bb_revert', 'Bollinger reversion', 'Buy a close under the lower band, sell back at the middle.',
    'A close below the lower Bollinger band (20 hours, 2 deviations) is a stretch. It bets on the snap back to the 20-hour average.',
    ['close < bb_lower(20,2)'], { stopPct: 4, maxHold: 48, any: ['close > bb_middle(20)'] }),
  P('rsi_revert', 'RSI 30 → 50', 'Buy RSI under 30, sell when it is back at 50.',
    'RSI(14) under 30 marks a sold-out hour. It buys that and sells once RSI is back to the neutral 50.',
    ['rsi(14) < 30'], { stopPct: 5, maxHold: 72, any: ['rsi(14) > 50'] }),
  P('donchian', 'Donchian 20/10', 'Buy a 20-hour high, sell a 10-hour low.',
    'The classic channel: in on a close above the 20-hour high, out on a close below the 10-hour low. No target, it lets winners run.',
    ['close > highest(20)'], { stopPct: 6, maxHold: 240, any: ['close < lowest(10)'] }),
];
export const PLAYBOOK = RAW.map((p) => {
  const rule = normalizeRule(p.raw);
  return { id: p.id, name: p.name, short: p.short, about: p.about, rule, plain: rulePlain(rule), stopPct: rule.exit.stopPct, takePct: rule.exit.takePct, maxHold: rule.exit.maxHold };
});
export const PLAYBOOK_BY_ID = Object.fromEntries(PLAYBOOK.map((p) => [p.id, p]));
export function playbookRule(id, over = {}) {
  const p = PLAYBOOK_BY_ID[id]; if (!p) return null;
  return normalizeRule({ ...p.rule, ...over, exit: { ...p.rule.exit, ...(over.exit || {}) } });
}
