import { useState, useEffect, useCallback, useRef } from 'react';
import './App.css';

interface TileRow {
  id: number;
  y: number;
  blackCol: number;
  clicked: boolean;
}

type GameState = 'menu' | 'difficulty' | 'custom' | 'playing' | 'paused' | 'gameover';
type Difficulty = 'easy' | 'medium' | 'hard' | 'custom';

const COLS = 4;
const TILE_HEIGHT = 150; // Increased from 100 to 150 for better visibility
const CONTAINER_HEIGHT = 1000; // Doubled from 500 to 1000

// Difficulty settings
const DIFFICULTY_SETTINGS = {
  easy: {
    initialSpeed: 1.5,
    speedIncreaseRate: 0.0003,
    maxSpeed: 5,
  },
  medium: {
    initialSpeed: 2.5,
    speedIncreaseRate: 0.0005,
    maxSpeed: 8,
  },
  hard: {
    initialSpeed: 4,
    speedIncreaseRate: 0.0008,
    maxSpeed: 12,
  },
  custom: {
    initialSpeed: 5,
    speedIncreaseRate: 0.001,
    maxSpeed: 15,
  },
};

function App() {
  const [gameState, setGameState] = useState<GameState>('menu');
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const [score, setScore] = useState(0);
  const [rows, setRows] = useState<TileRow[]>([]);
  const [gameOverReason, setGameOverReason] = useState('');
  const [customInitialSpeed, setCustomInitialSpeed] = useState(5);
  const [customMaxSpeed, setCustomMaxSpeed] = useState(15);
  const [countdown, setCountdown] = useState(3);
  const gameLoopRef = useRef<number | null>(null);
  const rowIdCounter = useRef(0);
  const frameCount = useRef(0);
  const currentSpeed = useRef(DIFFICULTY_SETTINGS.medium.initialSpeed);
  const pressedColumn = useRef<number | null>(null);
  const lastClickedRowId = useRef<number | null>(null);

  const createRow = useCallback((y: number): TileRow => ({
    id: rowIdCounter.current++,
    y,
    blackCol: Math.floor(Math.random() * COLS),
    clicked: false,
  }), []);

  const startGame = useCallback((selectedDifficulty: Difficulty) => {
    setDifficulty(selectedDifficulty);
    setScore(0);
    rowIdCounter.current = 0;
    frameCount.current = 0;

    // Set initial speed based on difficulty
    if (selectedDifficulty === 'custom') {
      currentSpeed.current = customInitialSpeed;
      // Update custom settings in DIFFICULTY_SETTINGS
      DIFFICULTY_SETTINGS.custom.initialSpeed = customInitialSpeed;
      DIFFICULTY_SETTINGS.custom.maxSpeed = customMaxSpeed;
      DIFFICULTY_SETTINGS.custom.speedIncreaseRate = (customMaxSpeed - customInitialSpeed) / 10000;
    } else {
      currentSpeed.current = DIFFICULTY_SETTINGS[selectedDifficulty].initialSpeed;
    }

    pressedColumn.current = null;
    lastClickedRowId.current = null;

    const initialRows: TileRow[] = [];
    // Start tiles higher up - add padding at the top
    // Start from -7 to have tiles begin above the visible area
    for (let i = -7; i < 3; i++) {
      initialRows.push(createRow(i * TILE_HEIGHT));
    }
    setRows(initialRows);

    // Start countdown
    setCountdown(3);
    setGameState('playing');
    setGameOverReason('');
  }, [createRow, customInitialSpeed, customMaxSpeed]);

  const handleTileClick = useCallback((rowId: number, colIndex: number) => {
    if (gameState !== 'playing' || countdown > 0) return;

    setRows(currentRows => {
      const row = currentRows.find(r => r.id === rowId);
      if (!row) return currentRows;

      if (colIndex !== row.blackCol) {
        setGameState('gameover');
        setGameOverReason('You tapped a white tile!');
        return currentRows;
      }

      if (row.clicked) return currentRows;

      setScore(prev => prev + 1);
      lastClickedRowId.current = rowId;
      return currentRows.map(r =>
        r.id === rowId ? { ...r, clicked: true } : r
      );
    });
  }, [gameState, countdown]);

  const handleColumnPress = useCallback((colIndex: number) => {
    if (gameState !== 'playing' || countdown > 0) return;
    pressedColumn.current = colIndex;
  }, [gameState, countdown]);

  const handleColumnRelease = useCallback(() => {
    pressedColumn.current = null;
  }, []);

  // Auto-click tiles in pressed column
  useEffect(() => {
    if (gameState !== 'playing' || countdown > 0 || pressedColumn.current === null) return;

    const interval = setInterval(() => {
      const col = pressedColumn.current;
      if (col === null) return;

      setRows(currentRows => {
        // Find the bottommost unclicked black tile in this column
        const tilesToClick = currentRows
          .filter(r => r.blackCol === col && !r.clicked && r.y >= 0 && r.y < CONTAINER_HEIGHT)
          .sort((a, b) => b.y - a.y); // Sort by y descending (bottom first)

        if (tilesToClick.length === 0) return currentRows;

        const tileToClick = tilesToClick[0];

        // Prevent clicking the same tile twice
        if (lastClickedRowId.current === tileToClick.id) return currentRows;

        setScore(s => s + 1);
        lastClickedRowId.current = tileToClick.id;

        return currentRows.map(r =>
          r.id === tileToClick.id ? { ...r, clicked: true } : r
        );
      });
    }, 100); // Check every 100ms

    return () => clearInterval(interval);
  }, [gameState]);

  const pauseGame = useCallback(() => {
    setGameState('paused');
  }, []);

  const resumeGame = useCallback(() => {
    setGameState('playing');
  }, []);

  // Countdown timer effect
  useEffect(() => {
    if (gameState === 'playing' && countdown > 0) {
      const timer = setTimeout(() => {
        setCountdown(countdown - 1);
      }, 1000);
      return () => clearTimeout(timer);
    }
  }, [gameState, countdown]);

  useEffect(() => {
    if (gameState !== 'playing') {
      if (gameLoopRef.current) {
        cancelAnimationFrame(gameLoopRef.current);
        gameLoopRef.current = null;
      }
      return;
    }

    // Don't start game loop until countdown is finished
    if (countdown > 0) {
      return;
    }

    const settings = DIFFICULTY_SETTINGS[difficulty];

    const gameLoop = () => {
      frameCount.current++;

      // Gradually increase speed over time
      if (currentSpeed.current < settings.maxSpeed) {
        currentSpeed.current = Math.min(
          settings.maxSpeed,
          settings.initialSpeed + frameCount.current * settings.speedIncreaseRate
        );
      }

      setRows(currentRows => {
        // Move all rows down with current speed
        const movedRows = currentRows.map(row => ({
          ...row,
          y: row.y + currentSpeed.current
        }));

        // Check for missed black tiles (after grace period of 120 frames ~ 2 seconds)
        // A tile is missed if it's not clicked and has passed the bottom of the container
        const missedRow = frameCount.current > 120 && movedRows.find(r =>
          !r.clicked && r.y > CONTAINER_HEIGHT
        );

        if (missedRow) {
          setGameState('gameover');
          setGameOverReason('You missed a black tile!');
          return currentRows;
        }

        // Remove rows off screen (only after checking for missed tiles)
        let visibleRows = movedRows.filter(r => r.y < CONTAINER_HEIGHT + TILE_HEIGHT);

        // Spawn new rows to maintain consistent spacing
        // Always keep tiles spawning at the top with exact TILE_HEIGHT spacing
        if (visibleRows.length === 0) {
          // If no tiles, spawn initial tile
          visibleRows.unshift(createRow(-TILE_HEIGHT));
        } else {
          // Find the topmost tile
          const topmostY = Math.min(...visibleRows.map(r => r.y));

          // Spawn new tiles to fill the space above the screen
          // Keep spawning until the topmost tile is above the spawn threshold
          // This ensures consistent TILE_HEIGHT spacing
          if (topmostY >= -TILE_HEIGHT) {
            // The topmost tile has moved down, spawn a new one above it
            visibleRows.unshift(createRow(topmostY - TILE_HEIGHT));
          }
        }

        return visibleRows;
      });

      gameLoopRef.current = requestAnimationFrame(gameLoop);
    };

    gameLoopRef.current = requestAnimationFrame(gameLoop);

    return () => {
      if (gameLoopRef.current) {
        cancelAnimationFrame(gameLoopRef.current);
      }
    };
  }, [gameState, countdown, difficulty, createRow]);

  useEffect(() => {
    const preventDefault = (e: Event) => {
      if (gameState === 'playing') e.preventDefault();
    };
    document.addEventListener('touchmove', preventDefault, { passive: false });
    return () => document.removeEventListener('touchmove', preventDefault);
  }, [gameState]);

  return (
    <div className="min-h-screen bg-gray-900 flex flex-col items-center justify-center overflow-hidden">
      <div className="w-full max-w-md px-4 py-4 flex justify-between items-center">
        <h1 className="text-2xl font-bold text-white">Piano Tiles</h1>
        <div className="text-xl font-mono text-white">Score: {score}</div>
      </div>

      <div 
        className="relative w-full max-w-md bg-gray-800 overflow-hidden touch-none select-none"
        style={{ touchAction: 'none', height: `${CONTAINER_HEIGHT}px` }}
      >
        {gameState === 'menu' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-gray-900/95 z-50">
            <h2 className="text-4xl font-bold text-white mb-8">Piano Tiles</h2>
            <p className="text-gray-400 mb-8 text-center px-8">
              Tap the black tiles as they fall.<br/>
              Don&apos;t tap white tiles!<br/>
              Don&apos;t miss any black tiles!<br/>
              <span className="text-blue-400 mt-2 block">Hold a column to auto-tap!</span>
            </p>
            <button
              onClick={() => setGameState('difficulty')}
              className="px-8 py-4 bg-blue-600 hover:bg-blue-700 text-white text-xl font-bold rounded-lg transition-colors active:scale-95"
            >
              Start Game
            </button>
          </div>
        )}

        {gameState === 'difficulty' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-gray-900/95 z-50 overflow-y-auto">
            <h2 className="text-3xl font-bold text-white mb-8">Select Difficulty</h2>
            <div className="flex flex-col gap-4 w-64">
              <button
                onClick={() => startGame('easy')}
                className="px-8 py-4 bg-green-600 hover:bg-green-700 text-white text-xl font-bold rounded-lg transition-colors active:scale-95"
              >
                Easy
                <div className="text-sm font-normal mt-1">Slower speed</div>
              </button>
              <button
                onClick={() => startGame('medium')}
                className="px-8 py-4 bg-yellow-600 hover:bg-yellow-700 text-white text-xl font-bold rounded-lg transition-colors active:scale-95"
              >
                Medium
                <div className="text-sm font-normal mt-1">Normal speed</div>
              </button>
              <button
                onClick={() => startGame('hard')}
                className="px-8 py-4 bg-red-600 hover:bg-red-700 text-white text-xl font-bold rounded-lg transition-colors active:scale-95"
              >
                Hard
                <div className="text-sm font-normal mt-1">Fast speed!</div>
              </button>
              <button
                onClick={() => setGameState('custom')}
                className="px-8 py-4 bg-purple-600 hover:bg-purple-700 text-white text-xl font-bold rounded-lg transition-colors active:scale-95"
              >
                Custom
                <div className="text-sm font-normal mt-1">Set your own speed!</div>
              </button>
              <button
                onClick={() => setGameState('menu')}
                className="px-8 py-3 bg-gray-600 hover:bg-gray-700 text-white text-lg rounded-lg transition-colors active:scale-95"
              >
                Back
              </button>
            </div>
          </div>
        )}

        {gameState === 'custom' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-gray-900/95 z-50 overflow-y-auto px-8 py-8">
            <h2 className="text-3xl font-bold text-white mb-6">Custom Speed</h2>

            <div className="w-full max-w-sm mb-6">
              <label className="block text-white text-lg mb-2">
                Initial Speed: <span className="text-blue-400 font-bold">{customInitialSpeed}</span>
              </label>
              <input
                type="range"
                min="1"
                max="20"
                step="0.5"
                value={customInitialSpeed}
                onChange={(e) => setCustomInitialSpeed(parseFloat(e.target.value))}
                className="w-full h-2 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-blue-600"
              />
              <div className="flex justify-between text-gray-400 text-sm mt-1">
                <span>Slow (1)</span>
                <span>Fast (20)</span>
              </div>
            </div>

            <div className="w-full max-w-sm mb-8">
              <label className="block text-white text-lg mb-2">
                Max Speed: <span className="text-red-400 font-bold">{customMaxSpeed}</span>
              </label>
              <input
                type="range"
                min={customInitialSpeed}
                max="30"
                step="0.5"
                value={customMaxSpeed}
                onChange={(e) => setCustomMaxSpeed(parseFloat(e.target.value))}
                className="w-full h-2 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-red-600"
              />
              <div className="flex justify-between text-gray-400 text-sm mt-1">
                <span>Min ({customInitialSpeed})</span>
                <span>Extreme (30)</span>
              </div>
            </div>

            <div className="flex flex-col gap-4 w-64">
              <button
                onClick={() => startGame('custom')}
                className="px-8 py-4 bg-purple-600 hover:bg-purple-700 text-white text-xl font-bold rounded-lg transition-colors active:scale-95"
              >
                Start Game
              </button>
              <button
                onClick={() => setGameState('difficulty')}
                className="px-8 py-3 bg-gray-600 hover:bg-gray-700 text-white text-lg rounded-lg transition-colors active:scale-95"
              >
                Back
              </button>
            </div>
          </div>
        )}

        {gameState === 'paused' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-gray-900/95 z-50">
            <h2 className="text-4xl font-bold text-yellow-500 mb-4">Paused</h2>
            <p className="text-2xl text-white mb-8">Score: {score}</p>
            <div className="flex flex-col gap-4">
              <button
                onClick={resumeGame}
                className="px-8 py-4 bg-green-600 hover:bg-green-700 text-white text-xl font-bold rounded-lg transition-colors active:scale-95"
              >
                Resume
              </button>
              <button
                onClick={() => setGameState('menu')}
                className="px-8 py-4 bg-gray-600 hover:bg-gray-700 text-white text-xl font-bold rounded-lg transition-colors active:scale-95"
              >
                Main Menu
              </button>
            </div>
          </div>
        )}

        {gameState === 'gameover' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-gray-900/95 z-50">
            <h2 className="text-4xl font-bold text-red-500 mb-4">Game Over</h2>
            <p className="text-gray-400 mb-2">{gameOverReason}</p>
            <p className="text-2xl text-white mb-8">Final Score: {score}</p>
            <div className="flex flex-col gap-4">
              <button
                onClick={() => startGame(difficulty)}
                className="px-8 py-4 bg-blue-600 hover:bg-blue-700 text-white text-xl font-bold rounded-lg transition-colors active:scale-95"
              >
                Play Again
              </button>
              <button
                onClick={() => setGameState('difficulty')}
                className="px-8 py-4 bg-gray-600 hover:bg-gray-700 text-white text-xl font-bold rounded-lg transition-colors active:scale-95"
              >
                Change Difficulty
              </button>
              <button
                onClick={() => setGameState('menu')}
                className="px-8 py-4 bg-gray-600 hover:bg-gray-700 text-white text-lg rounded-lg transition-colors active:scale-95"
              >
                Main Menu
              </button>
            </div>
          </div>
        )}

        {gameState === 'playing' && (
          <>
            {/* Countdown overlay */}
            {countdown > 0 && (
              <div className="absolute inset-0 flex items-center justify-center bg-gray-900/80 z-50 pointer-events-none">
                <div className="text-9xl font-bold text-white animate-pulse">
                  {countdown}
                </div>
              </div>
            )}

            {/* Pause button */}
            <button
              onClick={pauseGame}
              className="absolute top-4 right-4 z-40 px-4 py-2 bg-yellow-600 hover:bg-yellow-700 text-white font-bold rounded-lg transition-colors active:scale-95"
            >
              ⏸ Pause
            </button>

            {/* Tiles */}
            {rows.map(row => (
              <div
                key={row.id}
                className="absolute left-0 right-0 flex"
                style={{ top: `${row.y}px`, height: `${TILE_HEIGHT}px` }}
              >
                {[0, 1, 2, 3].map(colIndex => {
                  const isBlack = colIndex === row.blackCol;
                  const isClicked = row.clicked && isBlack;
                  return (
                    <div
                      key={colIndex}
                      className={`flex-1 h-full border border-gray-500 cursor-pointer ${
                        isBlack ? (isClicked ? 'bg-gray-500' : 'bg-black') : 'bg-white'
                      }`}
                      onClick={() => handleTileClick(row.id, colIndex)}
                      onTouchStart={(e) => {
                        e.preventDefault();
                        handleTileClick(row.id, colIndex);
                        handleColumnPress(colIndex);
                      }}
                      onTouchEnd={(e) => {
                        e.preventDefault();
                        handleColumnRelease();
                      }}
                      onMouseDown={() => handleColumnPress(colIndex)}
                      onMouseUp={handleColumnRelease}
                      onMouseLeave={handleColumnRelease}
                    />
                  );
                })}
              </div>
            ))}
          </>
        )}

        <div className="absolute bottom-0 left-0 right-0 h-1 bg-red-500/50 pointer-events-none" />
      </div>

      <div className="mt-4 text-gray-500 text-sm text-center px-4">
        Tap black tiles • Hold column to auto-tap • Avoid white tiles
      </div>
    </div>
  );
}

export default App;
