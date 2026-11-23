'use client';

import { useSyncExternalStore } from 'react';
import styles from './book.module.css';

const KEY = 'lunaria_story_reduce_motion';
const CHANGE = 'lunaria:story-motion';
let reducedInMemory = false;

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGE, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(CHANGE, onChange);
    window.removeEventListener('storage', onChange);
  };
}

function readPreference() {
  try {
    return window.localStorage.getItem(KEY) === '1';
  } catch {
    return reducedInMemory;
  }
}

export function StoryMotion() {
  const reduced = useSyncExternalStore(subscribe, readPreference, () => false);

  function toggle() {
    reducedInMemory = !reduced;
    try {
      window.localStorage.setItem(KEY, reducedInMemory ? '1' : '0');
    } catch { /* 記憶中の設定を使う */ }
    window.dispatchEvent(new Event(CHANGE));
  }

  return (
    <div className={styles.settings}>
      <label className={styles.motionChoice}>
        <input type="checkbox" checked={reduced} onChange={toggle} />
        演出を減らす
      </label>
    </div>
  );
}
