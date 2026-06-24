import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { supabase } from './supabaseClient';

// ---- constants ----
const CAL_PER_LB = 3500;
const MONTH_NAMES = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const DOW = ['S','M','T','W','T','F','S'];

function pad(n) { return n < 10 ? `0${n}` : `${n}`; }
function dateKey(y, m, d) { return `${y}-${pad(m + 1)}-${pad(d)}`; }
function todayKey() {
  const t = new Date();
  return dateKey(t.getFullYear(), t.getMonth(), t.getDate());
}

export default function App() {
  const [entries, setEntries] = useState({});   // { '2026-06-24': caloriesNumber } (+deficit / -surplus)
  const [weights, setWeights] = useState({});   // { '2026-06-24': lbsNumber }
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const [saveState, setSaveState] = useState('idle'); // idle | saving | saved | error
  const [cursor, setCursor] = useState(() => {
    const t = new Date();
    return { year: t.getFullYear(), month: t.getMonth() };
  });
  const [selectedKey, setSelectedKey] = useState(todayKey());
  const [calorieInput, setCalorieInput] = useState('');
  const [inputMode, setInputMode] = useState('deficit'); // 'deficit' | 'surplus'
  const [weightInput, setWeightInput] = useState('');
  const [showWeightField, setShowWeightField] = useState(false);

  const saveTimeoutRef = useRef(null);

  // ---- load all rows from Supabase once on mount ----
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data, error } = await supabase
        .from('days')
        .select('date, calories, weight');

      if (cancelled) return;

      if (error) {
        setLoadError(error.message);
        setLoaded(true);
        return;
      }

      const nextEntries = {};
      const nextWeights = {};
      (data || []).forEach(row => {
        if (row.calories !== null && row.calories !== undefined) {
          nextEntries[row.date] = row.calories;
        }
        if (row.weight !== null && row.weight !== undefined) {
          nextWeights[row.date] = Number(row.weight);
        }
      });
      setEntries(nextEntries);
      setWeights(nextWeights);
      setLoaded(true);
    })();
    return () => { cancelled = true; };
  }, []);

  // sync form fields to selected day
  useEffect(() => {
    const v = entries[selectedKey];
    if (v === undefined) {
      setCalorieInput('');
      setInputMode('deficit');
    } else {
      setInputMode(v < 0 ? 'surplus' : 'deficit');
      setCalorieInput(String(Math.abs(v)));
    }
    const w = weights[selectedKey];
    setWeightInput(w !== undefined ? String(w) : '');
    setShowWeightField(w !== undefined);
  }, [selectedKey, entries, weights]);

  // ---- core projection logic ----
  const projection = useMemo(() => {
    const weightDates = Object.keys(weights).sort();
    const todayK = todayKey();
    const eligibleWeightDates = weightDates.filter(d => d <= todayK);
    if (eligibleWeightDates.length === 0) {
      return { hasBaseline: false };
    }
    const lastWeightDate = eligibleWeightDates[eligibleWeightDates.length - 1];
    const baseline = weights[lastWeightDate];

    const calorieSum = Object.entries(entries)
      .filter(([date]) => date > lastWeightDate && date <= todayK)
      .reduce((sum, [, cal]) => sum + cal, 0);

    const deltaLbs = calorieSum / CAL_PER_LB;
    const projected = baseline - deltaLbs;

    return {
      hasBaseline: true,
      baseline,
      baselineDate: lastWeightDate,
      deltaLbs,
      projected,
    };
  }, [entries, weights]);

  const totals = useMemo(() => {
    const values = Object.values(entries);
    const deficitDays = values.filter(v => v > 0).length;
    const overDays = values.filter(v => v < 0).length;
    return { deficitDays, overDays, loggedDays: values.length };
  }, [entries]);

  // ---- persistence: upsert one row per day, or delete if day is now empty ----
  const persistDay = useCallback(async (key, calories, weight) => {
    setSaveState('saving');
    try {
      const hasCalories = calories !== null && calories !== undefined && calories !== 0;
      const hasWeight = weight !== null && weight !== undefined;

      if (!hasCalories && !hasWeight) {
        const { error } = await supabase.from('days').delete().eq('date', key);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('days').upsert({
          date: key,
          calories: hasCalories ? calories : null,
          weight: hasWeight ? weight : null,
          updated_at: new Date().toISOString(),
        });
        if (error) throw error;
      }
      setSaveState('saved');
      clearTimeout(saveTimeoutRef.current);
      saveTimeoutRef.current = setTimeout(() => setSaveState('idle'), 1200);
    } catch (e) {
      console.error(e);
      setSaveState('error');
    }
  }, []);

  function saveDay(key, calories, weight) {
    setEntries(prevE => {
      const nextE = { ...prevE };
      if (!calories) {
        delete nextE[key];
      } else {
        nextE[key] = calories;
      }
      return nextE;
    });
    setWeights(prevW => {
      const nextW = { ...prevW };
      if (weight === null || weight === undefined) {
        delete nextW[key];
      } else {
        nextW[key] = weight;
      }
      return nextW;
    });
    persistDay(key, calories, weight);
  }

  function handleSubmit(e) {
    e.preventDefault();
    const n = parseInt(calorieInput, 10);
    const calories = (!isNaN(n) && n > 0) ? (inputMode === 'surplus' ? -n : n) : 0;
    const w = parseFloat(weightInput);
    const weight = (showWeightField && !isNaN(w) && w > 0) ? w : null;
    saveDay(selectedKey, calories, weight);
  }

  function clearDay() {
    setCalorieInput('');
    setWeightInput('');
    setShowWeightField(false);
    saveDay(selectedKey, 0, null);
  }

  // ---- calendar grid ----
  const grid = useMemo(() => {
    const { year, month } = cursor;
    const firstDow = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells = [];
    for (let i = 0; i < firstDow; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(d);
    return cells;
  }, [cursor]);

  const monthLabel = `${MONTH_NAMES[cursor.month]} ${cursor.year}`;
  const isFuture = (y, m, d) => {
    const t = new Date();
    t.setHours(0, 0, 0, 0);
    return new Date(y, m, d) > t;
  };

  function changeMonth(delta) {
    setCursor(prev => {
      let m = prev.month + delta;
      let y = prev.year;
      if (m < 0) { m = 11; y -= 1; }
      if (m > 11) { m = 0; y += 1; }
      return { year: y, month: m };
    });
  }

  const selectedDate = (() => {
    const [y, m, d] = selectedKey.split('-').map(Number);
    return new Date(y, m - 1, d);
  })();

  if (!loaded) {
    return (
      <div style={styles.page}>
        <div style={styles.loadingText}>loading your log…</div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div style={styles.page}>
        <div style={styles.errorBox}>
          <strong>Couldn't connect to the database.</strong>
          <p style={{ marginTop: 8 }}>{loadError}</p>
          <p style={{ marginTop: 8, fontSize: 12.5 }}>
            Check that VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are set correctly,
            and that the "days" table exists.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div style={styles.page}>
      <style>{globalCss}</style>
      <div style={styles.bgGlowOne} />
      <div style={styles.bgGlowTwo} />
      <div style={styles.container}>

        {/* ---- header / floating island ---- */}
        <header style={styles.island}>
          <div style={styles.eyebrow}>
            {projection.hasBaseline ? 'projected, from your last weigh-in' : 'log a weight to start your projection'}
          </div>

          {projection.hasBaseline ? (
            <>
              <div style={styles.totalRow}>
                <span style={styles.totalNumber}>{projection.projected.toFixed(1)}</span>
                <span style={styles.totalUnit}>lbs</span>
              </div>
              <div style={styles.deltaRow}>
                <span style={projection.deltaLbs >= 0 ? styles.deltaPillDown : styles.deltaPillUp}>
                  {projection.deltaLbs >= 0 ? '−' : '+'}{Math.abs(projection.deltaLbs).toFixed(1)} lb
                </span>
                <span style={styles.deltaSub}>
                  since {formatShort(projection.baselineDate)} ({projection.baseline.toFixed(1)} lb)
                </span>
              </div>
            </>
          ) : (
            <div style={styles.emptyIslandHint}>tap today, then "log weight" below ↓</div>
          )}

          <div style={styles.subline}>
            {totals.deficitDays} deficit day{totals.deficitDays === 1 ? '' : 's'} logged
            {totals.overDays > 0 ? ` · ${totals.overDays} over` : ''}
          </div>
        </header>

        {/* ---- calendar ---- */}
        <section style={styles.glassCard}>
          <div style={styles.calendarHeader}>
            <button style={styles.navBtn} onClick={() => changeMonth(-1)} aria-label="Previous month">‹</button>
            <span style={styles.monthLabel}>{monthLabel}</span>
            <button style={styles.navBtn} onClick={() => changeMonth(1)} aria-label="Next month">›</button>
          </div>

          <div style={styles.dowRow}>
            {DOW.map((d, i) => <span key={i} style={styles.dowCell}>{d}</span>)}
          </div>

          <div style={styles.grid}>
            {grid.map((d, i) => {
              if (d === null) return <div key={i} style={styles.emptyCell} />;
              const key = dateKey(cursor.year, cursor.month, d);
              const val = entries[key];
              const weighed = weights[key] !== undefined;
              const future = isFuture(cursor.year, cursor.month, d);
              const isSelected = key === selectedKey;
              const isToday = key === todayKey();

              let dotStyle = styles.dotNone;
              if (val !== undefined) {
                dotStyle = val > 0 ? styles.dotDeficit : styles.dotOver;
              }

              return (
                <button
                  key={i}
                  onClick={() => !future && setSelectedKey(key)}
                  disabled={future}
                  style={{
                    ...styles.dayCell,
                    ...(isSelected ? styles.dayCellSelected : {}),
                    ...(future ? styles.dayCellFuture : {}),
                  }}
                  aria-label={key}
                >
                  {weighed && <span style={styles.weighRing} />}
                  <span style={{
                    ...styles.dayNumber,
                    ...(isToday ? styles.dayNumberToday : {}),
                  }}>{d}</span>
                  <span style={dotStyle} />
                </button>
              );
            })}
          </div>

          <div style={styles.legend}>
            <span style={styles.legendItem}><span style={styles.dotDeficit} /> deficit</span>
            <span style={styles.legendItem}><span style={styles.dotOver} /> over</span>
            <span style={styles.legendItem}><span style={styles.weighRingLegend} /> weighed in</span>
          </div>
        </section>

        {/* ---- entry form ---- */}
        <section style={styles.glassCard}>
          <div style={styles.entryLabel}>
            {selectedDate.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}
          </div>

          <form onSubmit={handleSubmit} style={styles.form}>
            <div style={styles.fieldLabel}>calories</div>
            <div style={styles.toggleRow}>
              <button
                type="button"
                onClick={() => setInputMode('deficit')}
                style={{ ...styles.toggleBtn, ...(inputMode === 'deficit' ? styles.toggleBtnActiveDeficit : {}) }}
              >
                deficit
              </button>
              <button
                type="button"
                onClick={() => setInputMode('surplus')}
                style={{ ...styles.toggleBtn, ...(inputMode === 'surplus' ? styles.toggleBtnActiveOver : {}) }}
              >
                over / surplus
              </button>
            </div>

            <div style={styles.inputRow}>
              <input
                type="number"
                inputMode="numeric"
                min="0"
                placeholder="0"
                value={calorieInput}
                onChange={e => setCalorieInput(e.target.value)}
                style={styles.input}
              />
              <span style={styles.inputUnit}>cal</span>
            </div>

            {showWeightField ? (
              <>
                <div style={{ ...styles.fieldLabel, marginTop: 6 }}>weight on the scale</div>
                <div style={styles.inputRow}>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.1"
                    min="0"
                    placeholder="0.0"
                    value={weightInput}
                    onChange={e => setWeightInput(e.target.value)}
                    style={styles.input}
                  />
                  <span style={styles.inputUnit}>lb</span>
                </div>
                <div style={styles.weightNote}>
                  this becomes your new baseline — past deficit days stop counting toward today's number.
                </div>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setShowWeightField(true)}
                style={styles.linkBtn}
              >
                + log a weight for this day
              </button>
            )}

            <div style={styles.formActions}>
              <button type="submit" style={styles.saveBtn}>save day</button>
              {(entries[selectedKey] !== undefined || weights[selectedKey] !== undefined) && (
                <button type="button" onClick={clearDay} style={styles.clearBtn}>clear</button>
              )}
            </div>
          </form>

          {entries[selectedKey] !== undefined && (
            <div style={styles.dayMath}>
              ≈ {(Math.abs(entries[selectedKey]) / CAL_PER_LB).toFixed(2)} lb {entries[selectedKey] > 0 ? 'lost' : 'gained'} that day, on paper
            </div>
          )}

          <div style={styles.saveIndicator}>
            {saveState === 'saving' && 'saving…'}
            {saveState === 'saved' && 'saved'}
            {saveState === 'error' && 'could not save — check connection'}
            {saveState === 'idle' && '\u00A0'}
          </div>
        </section>

        <footer style={styles.footer}>
          the projection is logic, not a measurement. your real weight will still move with water, salt, hormones, and time of month — that's expected, and it's not a contradiction of the math above.
        </footer>

      </div>
    </div>
  );
}

function formatShort(key) {
  const [y, m, d] = key.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

const globalCss = `
  @import url('https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400;9..144,500;9..144,600&family=Inter:wght@400;500;600;700&display=swap');
  * { box-sizing: border-box; }
  html, body, #root { margin: 0; padding: 0; }
  input::-webkit-outer-spin-button,
  input::-webkit-inner-spin-button { -webkit-appearance: none; margin: 0; }
  button:focus-visible, input:focus-visible { outline: 2px solid #3EC6C0; outline-offset: 2px; }
  @media (prefers-reduced-motion: reduce) {
    * { transition: none !important; animation: none !important; }
  }
`;

const styles = {
  page: {
    minHeight: '100vh',
    background: 'linear-gradient(160deg, #EAF6F5 0%, #E3F0F2 45%, #DCEAF1 100%)',
    fontFamily: "'Inter', sans-serif",
    color: '#0F3D3E',
    padding: '32px 16px 48px',
    position: 'relative',
    overflow: 'hidden',
  },
  bgGlowOne: {
    position: 'absolute',
    top: -120,
    left: -80,
    width: 280,
    height: 280,
    borderRadius: '50%',
    background: 'radial-gradient(circle, rgba(62,198,192,0.25), transparent 70%)',
    filter: 'blur(10px)',
    pointerEvents: 'none',
  },
  bgGlowTwo: {
    position: 'absolute',
    top: 280,
    right: -100,
    width: 260,
    height: 260,
    borderRadius: '50%',
    background: 'radial-gradient(circle, rgba(124,147,168,0.25), transparent 70%)',
    filter: 'blur(10px)',
    pointerEvents: 'none',
  },
  loadingText: {
    padding: '40px 0',
    textAlign: 'center',
    color: '#5C7A7C',
    fontSize: 14,
  },
  errorBox: {
    maxWidth: 380,
    margin: '60px auto',
    background: 'rgba(255,255,255,0.7)',
    borderRadius: 20,
    padding: 20,
    color: '#0F3D3E',
    fontSize: 14,
    lineHeight: 1.5,
  },
  container: {
    maxWidth: 420,
    margin: '0 auto',
    position: 'relative',
    zIndex: 1,
  },

  island: {
    textAlign: 'center',
    marginBottom: 18,
    padding: '26px 22px 22px',
    borderRadius: 32,
    background: 'rgba(255,255,255,0.55)',
    backdropFilter: 'blur(18px)',
    WebkitBackdropFilter: 'blur(18px)',
    border: '1px solid rgba(255,255,255,0.6)',
    boxShadow: '0 1px 1px rgba(255,255,255,0.8) inset, 0 18px 40px rgba(15,61,62,0.10), 0 2px 8px rgba(15,61,62,0.06)',
  },
  eyebrow: {
    fontSize: 11,
    letterSpacing: '0.1em',
    textTransform: 'uppercase',
    color: '#5C8385',
    marginBottom: 10,
    fontWeight: 600,
  },
  totalRow: {
    display: 'flex',
    alignItems: 'baseline',
    justifyContent: 'center',
    gap: 8,
  },
  totalNumber: {
    fontFamily: "'Fraunces', serif",
    fontSize: 58,
    fontWeight: 600,
    color: '#1B8E89',
    lineHeight: 1,
    fontOpticalSizing: 'auto',
    textShadow: '0 1px 0 rgba(255,255,255,0.6)',
  },
  totalUnit: {
    fontSize: 17,
    color: '#4F7376',
    fontWeight: 600,
  },
  deltaRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 10,
    flexWrap: 'wrap',
  },
  deltaPillDown: {
    fontSize: 12.5,
    fontWeight: 700,
    color: '#1B8E89',
    background: 'rgba(168,230,207,0.55)',
    padding: '4px 10px',
    borderRadius: 999,
  },
  deltaPillUp: {
    fontSize: 12.5,
    fontWeight: 700,
    color: '#5A6E82',
    background: 'rgba(124,147,168,0.22)',
    padding: '4px 10px',
    borderRadius: 999,
  },
  deltaSub: {
    fontSize: 12,
    color: '#5C8385',
  },
  emptyIslandHint: {
    fontSize: 14,
    color: '#3D6164',
    padding: '14px 0 2px',
    fontWeight: 500,
  },
  subline: {
    fontSize: 12.5,
    color: '#5C8385',
    marginTop: 12,
  },

  glassCard: {
    background: 'rgba(255,255,255,0.6)',
    backdropFilter: 'blur(14px)',
    WebkitBackdropFilter: 'blur(14px)',
    borderRadius: 26,
    padding: '20px 18px',
    border: '1px solid rgba(255,255,255,0.55)',
    boxShadow: '0 1px 1px rgba(255,255,255,0.7) inset, 0 12px 30px rgba(15,61,62,0.08)',
    marginBottom: 16,
  },

  calendarHeader: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  navBtn: {
    background: 'rgba(255,255,255,0.7)',
    border: 'none',
    fontSize: 18,
    color: '#3D6164',
    cursor: 'pointer',
    width: 30,
    height: 30,
    borderRadius: '50%',
    lineHeight: 1,
    boxShadow: '0 1px 3px rgba(15,61,62,0.10)',
  },
  monthLabel: {
    fontSize: 14,
    fontWeight: 700,
    color: '#0F3D3E',
    letterSpacing: '0.01em',
  },
  dowRow: {
    display: 'grid',
    gridTemplateColumns: 'repeat(7, 1fr)',
    marginBottom: 4,
  },
  dowCell: {
    textAlign: 'center',
    fontSize: 11,
    color: '#7FA0A2',
    fontWeight: 600,
    padding: '4px 0',
  },
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(7, 1fr)',
    gap: 2,
  },
  emptyCell: { aspectRatio: '1' },
  dayCell: {
    aspectRatio: '1',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    background: 'transparent',
    border: 'none',
    borderRadius: 16,
    cursor: 'pointer',
    position: 'relative',
    transition: 'background 0.15s ease',
  },
  dayCellSelected: {
    background: 'rgba(62,198,192,0.18)',
    boxShadow: '0 1px 1px rgba(255,255,255,0.6) inset',
  },
  dayCellFuture: {
    opacity: 0.28,
    cursor: 'default',
  },
  dayNumber: {
    fontSize: 13,
    color: '#3D6164',
  },
  dayNumberToday: {
    fontWeight: 700,
    color: '#1B8E89',
  },
  weighRing: {
    position: 'absolute',
    top: 3,
    right: 3,
    width: 6,
    height: 6,
    borderRadius: '50%',
    border: '1.5px solid #1B8E89',
  },
  weighRingLegend: {
    width: 8,
    height: 8,
    borderRadius: '50%',
    border: '1.5px solid #1B8E89',
    display: 'inline-block',
  },
  dotNone: {
    width: 5,
    height: 5,
    borderRadius: '50%',
    background: 'rgba(124,147,168,0.18)',
    display: 'inline-block',
  },
  dotDeficit: {
    width: 5,
    height: 5,
    borderRadius: '50%',
    background: '#5FCFB8',
    display: 'inline-block',
  },
  dotOver: {
    width: 5,
    height: 5,
    borderRadius: '50%',
    background: '#7C93A8',
    display: 'inline-block',
  },
  legend: {
    display: 'flex',
    gap: 14,
    justifyContent: 'center',
    marginTop: 14,
    paddingTop: 14,
    borderTop: '1px solid rgba(124,147,168,0.18)',
    flexWrap: 'wrap',
  },
  legendItem: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    fontSize: 11,
    color: '#5C8385',
  },

  entryLabel: {
    fontSize: 14,
    fontWeight: 700,
    color: '#0F3D3E',
    marginBottom: 14,
  },
  form: {
    display: 'flex',
    flexDirection: 'column',
    gap: 10,
  },
  fieldLabel: {
    fontSize: 11.5,
    fontWeight: 600,
    color: '#5C8385',
    textTransform: 'uppercase',
    letterSpacing: '0.06em',
    marginBottom: 2,
  },
  toggleRow: {
    display: 'flex',
    gap: 8,
  },
  toggleBtn: {
    flex: 1,
    padding: '9px 0',
    borderRadius: 14,
    border: '1px solid rgba(124,147,168,0.25)',
    background: 'rgba(255,255,255,0.5)',
    color: '#5C8385',
    fontSize: 13,
    fontWeight: 600,
    cursor: 'pointer',
  },
  toggleBtnActiveDeficit: {
    background: 'rgba(95,207,184,0.28)',
    borderColor: '#5FCFB8',
    color: '#0F6E5F',
  },
  toggleBtnActiveOver: {
    background: 'rgba(124,147,168,0.25)',
    borderColor: '#7C93A8',
    color: '#3D5266',
  },
  inputRow: {
    display: 'flex',
    alignItems: 'center',
    border: '1px solid rgba(124,147,168,0.25)',
    borderRadius: 16,
    padding: '4px 16px',
    background: 'rgba(255,255,255,0.55)',
  },
  input: {
    flex: 1,
    border: 'none',
    background: 'transparent',
    outline: 'none',
    fontSize: 22,
    fontFamily: "'Fraunces', serif",
    color: '#0F3D3E',
    padding: '8px 0',
    width: '100%',
  },
  inputUnit: {
    fontSize: 13,
    color: '#7FA0A2',
  },
  linkBtn: {
    alignSelf: 'flex-start',
    background: 'none',
    border: 'none',
    color: '#1B8E89',
    fontSize: 13,
    fontWeight: 600,
    cursor: 'pointer',
    padding: '4px 2px',
  },
  weightNote: {
    fontSize: 11.5,
    color: '#7FA0A2',
    lineHeight: 1.5,
    marginTop: -2,
  },
  formActions: {
    display: 'flex',
    gap: 8,
    marginTop: 4,
  },
  saveBtn: {
    flex: 1,
    padding: '12px 0',
    borderRadius: 16,
    border: 'none',
    background: 'linear-gradient(135deg, #1B8E89, #3EC6C0)',
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: 700,
    cursor: 'pointer',
    boxShadow: '0 6px 16px rgba(27,142,137,0.30)',
  },
  clearBtn: {
    padding: '12px 18px',
    borderRadius: 16,
    border: '1px solid rgba(124,147,168,0.25)',
    background: 'rgba(255,255,255,0.4)',
    color: '#5C8385',
    fontSize: 14,
    cursor: 'pointer',
  },
  dayMath: {
    marginTop: 12,
    fontSize: 12.5,
    color: '#5C8385',
    textAlign: 'center',
  },
  saveIndicator: {
    marginTop: 10,
    fontSize: 11,
    color: '#7FA0A2',
    textAlign: 'center',
    height: 14,
  },
  footer: {
    marginTop: 8,
    fontSize: 12,
    lineHeight: 1.6,
    color: '#5C8385',
    textAlign: 'center',
    padding: '0 10px',
  },
};
