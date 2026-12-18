import type { GameTool, ProjectEvent } from "./project";

export type TemplateCategory =
  | "Trivia & Knowledge"
  | "Word Games"
  | "Visual Guessing"
  | "Chance & Giveaways"
  | "Puzzle & Adventure";

export type TemplateDraft = {
  name: string;
  description: string;
  overlay: {
    title: string;
    subtitle: string;
    showChat: boolean;
    showAlerts: boolean;
    showCharacter: boolean;
  };
  gameTools: GameTool[];
  controls: ProjectEvent[];
};

export type GameTemplate = {
  id: string;
  name: string;
  tagline: string;
  description: string;
  icon: string;
  /** Distinct picture for this template — never the shared kind image. */
  image: string;
  category: TemplateCategory | "Restricted";
  buildDraft: () => TemplateDraft;
  restricted?: boolean;
};

const cardSkin = (bg: string, accent: string) => ({
  questionCard: { backgroundColor: bg, textColor: "#ffffff", accentColor: accent, fontSize: 36 },
  answerCard: { backgroundColor: "#1c1030", textColor: "#ffffff", accentColor: "#ffd166", fontSize: 36 },
});

// ---------------------------------------------------------------------------
// 1. Trivia Night — classic Q&A trivia board with live team scoring
// ---------------------------------------------------------------------------
const triviaNight: GameTemplate = {
  id: "trivia-night",
  image: "/redesign/template-trivia-night.webp",
  name: "Trivia Night",
  tagline: "Classic Q&A showdown with live team scoring",
  description:
    "The headliner. A Jeopardy-style trivia board with 20 ready-to-play questions across four categories at the real show's values — 200 to 1000 a clue, harder as the value climbs — a question card for dramatic reveals, and a four-team scoreboard. Swap in your own questions and you're live.",
  icon: "🧠",
  category: "Trivia & Knowledge",
  buildDraft: () => ({
    name: "Trivia Night",
    description: "Classic Q&A trivia board with live team scoring. Edit the questions, rename the teams, go live.",
    overlay: { title: "TRIVIA NIGHT", subtitle: "THINK FAST · SCORE BIG", showChat: true, showAlerts: true, showCharacter: false },
    gameTools: [
      {
        id: "tn-board", type: "trivia-board", name: "Trivia Board", enabled: true, inToolbox: true, inOverlayBuild: false,
        config: { placement: {x:2,y:8,width:58,height:78},
          title: "Trivia Night Board",
          categories: [
            {
              name: "General Knowledge",
              questions: [
                { value: 200, question: "What is the largest planet in our solar system?", answer: "Jupiter", used: false },
                { value: 400, question: "How many continents are there on Earth?", answer: "7", used: false },
                { value: 600, question: "In what year did the Berlin Wall fall?", answer: "1989", used: false },
                { value: 800, question: "What is the largest ocean on Earth?", answer: "The Pacific Ocean", used: false },
                { value: 1000, question: "How many minutes are in a full day?", answer: "1440", used: false },
              ],
            },
            {
              name: "Movies & Music",
              questions: [
                { value: 200, question: "Which movie features the song “My Heart Will Go On”?", answer: "Titanic", used: false },
                { value: 400, question: "Who is known as the King of Pop?", answer: "Michael Jackson", used: false },
                { value: 600, question: "Which actor played Forrest Gump?", answer: "Tom Hanks", used: false },
                { value: 800, question: "Which movie features a cowboy named Woody and a space ranger named Buzz?", answer: "Toy Story", used: false },
                { value: 1000, question: "Who composed the music for Star Wars?", answer: "John Williams", used: false },
              ],
            },
            {
              name: "Science",
              questions: [
                { value: 200, question: "What is H2O commonly known as?", answer: "Water", used: false },
                { value: 400, question: "What force keeps our feet on the ground?", answer: "Gravity", used: false },
                { value: 600, question: "Which planet is known as the Red Planet?", answer: "Mars", used: false },
                { value: 800, question: "What gas do plants absorb from the air?", answer: "Carbon dioxide", used: false },
                { value: 1000, question: "How many legs does a spider have?", answer: "8", used: false },
              ],
            },
            {
              name: "Sports",
              questions: [
                { value: 200, question: "How many players does a soccer team field at once?", answer: "11", used: false },
                { value: 400, question: "In which sport would you perform a slam dunk?", answer: "Basketball", used: false },
                { value: 600, question: "In which sport would you use a shuttlecock?", answer: "Badminton", used: false },
                { value: 800, question: "How often are the Olympic Games held?", answer: "Every 4 years", used: false },
                { value: 1000, question: "In what year were the first modern Olympic Games held?", answer: "1896", used: false },
              ],
            },
          ],
        },
      },
      {
        id: "tn-pool", type: "trivia-list", name: "Trivia Question Pool", enabled: true, inToolbox: false, inOverlayBuild: false,
        config: {
          questions: [
            { question: "What is the largest planet in our solar system?", answer: "Jupiter", category: "General Knowledge" },
            { question: "How many continents are there on Earth?", answer: "7", category: "General Knowledge" },
            { question: "In what year did the Berlin Wall fall?", answer: "1989", category: "General Knowledge" },
            { question: "What is the largest ocean on Earth?", answer: "The Pacific Ocean", category: "General Knowledge" },
            { question: "How many minutes are in a full day?", answer: "1440", category: "General Knowledge" },
            { question: "Which movie features the song “My Heart Will Go On”?", answer: "Titanic", category: "Movies & Music" },
            { question: "Who is known as the King of Pop?", answer: "Michael Jackson", category: "Movies & Music" },
            { question: "Which actor played Forrest Gump?", answer: "Tom Hanks", category: "Movies & Music" },
            { question: "Which movie features a cowboy named Woody and a space ranger named Buzz?", answer: "Toy Story", category: "Movies & Music" },
            { question: "Who composed the music for Star Wars?", answer: "John Williams", category: "Movies & Music" },
            { question: "What is H2O commonly known as?", answer: "Water", category: "Science" },
            { question: "What force keeps our feet on the ground?", answer: "Gravity", category: "Science" },
            { question: "Which planet is known as the Red Planet?", answer: "Mars", category: "Science" },
            { question: "What gas do plants absorb from the air?", answer: "Carbon dioxide", category: "Science" },
            { question: "How many legs does a spider have?", answer: "8", category: "Science" },
            { question: "How many players does a soccer team field at once?", answer: "11", category: "Sports" },
            { question: "In which sport would you perform a slam dunk?", answer: "Basketball", category: "Sports" },
            { question: "In which sport would you use a shuttlecock?", answer: "Badminton", category: "Sports" },
            { question: "How often are the Olympic Games held?", answer: "Every 4 years", category: "Sports" },
            { question: "In what year were the first modern Olympic Games held?", answer: "1896", category: "Sports" },
          ],
        },
      },
      {
        id: "tn-card", type: "question-card", name: "Question Card", enabled: true, inToolbox: true, inOverlayBuild: false,
        config: { placement: {x:63,y:42,width:35,height:40}, poolId: "tn-pool", ...cardSkin("#101827", "#20e8ff") },
      },
      {
        id: "tn-scores", type: "scoreboard", name: "Team Scores", enabled: true, inToolbox: true, inOverlayBuild: false,
        config: { placement: {x:63,y:8,width:35,height:30},
          entries: [
            { id: "team-alpha", name: "Team Alpha", score: 0 },
            { id: "team-bravo", name: "Team Bravo", score: 0 },
            { id: "team-charlie", name: "Team Charlie", score: 0 },
            { id: "team-delta", name: "Team Delta", score: 0 },
          ],
        },
      },
    ],
    controls: [
      { id: "tn-show", label: "Show Question", action: "cards.show.tn-card", detail: "Draw an unused trivia question", toolIds: ["tn-card"] },
      { id: "tn-reveal", label: "Reveal Answer", action: "cards.reveal.tn-card", detail: "Reveal the answer when the host is ready", toolIds: ["tn-card"] },
      { id: "tn-clear", label: "Clear Card", action: "cards.clear.tn-card", detail: "Hide the question or answer", toolIds: ["tn-card"] },
      { id: "tn-new", label: "New Round", action: "cards.new-game.tn-card", detail: "Reset used questions for a fresh round", toolIds: ["tn-card"] },
      { id: "tn-board", label: "Show Trivia Board", action: "tool.tn-board", detail: "Display the full category board", toolIds: ["tn-board"] },
      { id: "tn-scores", label: "Show Scores", action: "cards.toggle.tn-scores", detail: "Show or hide the team scoreboard", toolIds: ["tn-scores"] },
    ],
  }),
};

// ---------------------------------------------------------------------------
// 2. Million Quiz — money-ladder quiz, $100 to $1,000,000
// ---------------------------------------------------------------------------
const millionQuiz: GameTemplate = {
  id: "million-quiz",
  image: "/redesign/template-million-quiz.webp",
  name: "Million Quiz",
  tagline: "Climb the money ladder to 1,000,000",
  description:
    "Who-Wants-to-Be-a-Millionaire style. Fifteen questions up the real ladder — 100 to 1,000,000, with safe havens at 1,000 and 32,000 — four choices on every question, a winnings tracker, and the three classic lifelines, each usable once. One wrong answer ends the run and drops you to your last safe haven — the drama is built in.",
  icon: "💰",
  category: "Trivia & Knowledge",
  buildDraft: () => {
    // The real show's ladder (15 questions, 1999–2004 and 2020– ):
    // 100, 200, 300, 500, 1,000, 2,000, 4,000, 8,000, 16,000, 32,000,
    // 64,000, 125,000, 250,000, 500,000, 1,000,000 — with safe havens
    // at 1,000 and 32,000: a wrong answer above a safe haven drops
    // you to it, never to zero. Every question has four choices.
    const rungs: { value: string; question: string; answer: string; options: string[]; correctIndex: number; safeHaven?: boolean }[] = [
      { value: "100", question: "What color do you get when you mix blue and yellow?", answer: "Green", options: ["Red", "Green", "Purple", "Orange"], correctIndex: 1 },
      { value: "200", question: "How many days are there in a leap year?", answer: "366", options: ["364", "365", "366", "367"], correctIndex: 2 },
      { value: "300", question: "What is the capital of France?", answer: "Paris", options: ["London", "Paris", "Rome", "Madrid"], correctIndex: 1 },
      { value: "500", question: "Which planet is known as the Red Planet?", answer: "Mars", options: ["Venus", "Mars", "Jupiter", "Saturn"], correctIndex: 1 },
      { value: "1,000", question: "Who wrote “Romeo and Juliet”?", answer: "William Shakespeare", options: ["Charles Dickens", "William Shakespeare", "Jane Austen", "Mark Twain"], correctIndex: 1, safeHaven: true },
      { value: "2,000", question: "What is the chemical symbol for gold?", answer: "Au", options: ["Gd", "Go", "Au", "Ag"], correctIndex: 2 },
      { value: "4,000", question: "In what year did humans first land on the Moon?", answer: "1969", options: ["1959", "1969", "1979", "1989"], correctIndex: 1 },
      { value: "8,000", question: "What is the largest ocean on Earth?", answer: "Pacific", options: ["Atlantic", "Indian", "Pacific", "Arctic"], correctIndex: 2 },
      { value: "16,000", question: "Who painted the Mona Lisa?", answer: "Leonardo da Vinci", options: ["Michelangelo", "Raphael", "Leonardo da Vinci", "Rembrandt"], correctIndex: 2 },
      { value: "32,000", question: "What is the only metal that is liquid at room temperature?", answer: "Mercury", options: ["Iron", "Mercury", "Lead", "Tin"], correctIndex: 1, safeHaven: true },
      { value: "64,000", question: "What is the largest hot desert in the world?", answer: "Sahara", options: ["Sahara", "Gobi", "Kalahari", "Mojave"], correctIndex: 0 },
      { value: "125,000", question: "Which element has the chemical symbol Fe?", answer: "Iron", options: ["Fluorine", "Iron", "Lead", "Fermium"], correctIndex: 1 },
      { value: "250,000", question: "In what year did the Berlin Wall fall?", answer: "1989", options: ["1979", "1989", "1991", "1999"], correctIndex: 1 },
      { value: "500,000", question: "What is the capital of Australia?", answer: "Canberra", options: ["Sydney", "Canberra", "Melbourne", "Perth"], correctIndex: 1 },
      { value: "1,000,000", question: "Which scientist proposed the theory of general relativity?", answer: "Albert Einstein", options: ["Isaac Newton", "Albert Einstein", "Niels Bohr", "Galileo Galilei"], correctIndex: 1 },
    ];
    const controls: ProjectEvent[] = [
      { id: "mq-show", label: "Show Question", action: "cards.show.mq-card", detail: "Draw the next ladder question", toolIds: ["mq-card"] },
      { id: "mq-reveal", label: "Reveal Answer", action: "cards.reveal.mq-card", detail: "Reveal the answer", toolIds: ["mq-card"] },
      { id: "mq-clear", label: "Clear Card", action: "cards.clear.mq-card", detail: "Hide the question or answer", toolIds: ["mq-card"] },
      { id: "mq-ladder", label: "Show Money Ladder", action: "tool.mq-board", detail: "Display the full money ladder", toolIds: ["mq-board"] },
      { id: "mq-winnings", label: "Show Winnings", action: "cards.toggle.mq-winnings", detail: "Show or hide the winnings tracker", toolIds: ["mq-winnings"] },
      { id: "mq-lifelines", label: "Show Lifelines", action: "cards.toggle.mq-lifelines", detail: "Show the remaining lifelines", toolIds: ["mq-lifelines"] },
      { id: "mq-new", label: "New Quiz", action: "cards.new-game.mq-card", detail: "Reset the ladder for a new contestant", toolIds: ["mq-card"] },
    ];
    return {
      name: "Million Quiz",
      description: "Money-ladder quiz: 15 questions from 100 to 1,000,000, four choices each, safe havens at 1,000 and 32,000, lifelines once each.",
      overlay: { title: "MILLION QUIZ", subtitle: "ONE QUESTION AWAY FROM 1,000,000", showChat: true, showAlerts: true, showCharacter: false },
      gameTools: [
        {
          id: "mq-board", type: "trivia-board", name: "Money Ladder", enabled: true, inToolbox: true, inOverlayBuild: false,
          config: { placement: {x:2,y:8,width:58,height:78},
            title: "Money Ladder",
            categories: [
              {
                name: "The Ladder",
                questions: rungs.map((rung) => ({ value: rung.value, question: rung.question, answer: rung.answer, options: rung.options, correctIndex: rung.correctIndex, ...(rung.safeHaven ? { safeHaven: true } : {}), used: false })),
              },
            ],
          },
        },
        {
          id: "mq-pool", type: "trivia-list", name: "Ladder Question Pool", enabled: true, inToolbox: false, inOverlayBuild: false,
          config: { questions: rungs.map((rung) => ({ question: rung.question, answer: rung.answer, category: rung.value, options: rung.options, correctIndex: rung.correctIndex, ...(rung.safeHaven ? { safeHaven: true } : {}) })) },
        },
        {
          id: "mq-card", type: "question-card", name: "Million Question Card", enabled: true, inToolbox: true, inOverlayBuild: false,
          config: { placement: {x:63,y:59,width:35,height:30}, poolId: "mq-pool", ...cardSkin("#0d1b2a", "#ffd166") },
        },
        {
          id: "mq-winnings", type: "scoreboard", name: "Winnings", enabled: true, inToolbox: true, inOverlayBuild: false,
          config: { placement: {x:63,y:8,width:35,height:20}, entries: [{ id: "contestant", name: "Contestant", score: 0 }] },
        },
        {
          id: "mq-lifelines", type: "game-tool-list", name: "Lifelines", enabled: true, inToolbox: true, inOverlayBuild: false,
          config: { placement: {x:63,y:31,width:35,height:25},
            entries: [
              { id: "fifty", name: "50:50", meaning: "Remove two wrong answers — once per game" },
              { id: "phone", name: "Phone a Friend", meaning: "Call someone for 30 seconds of help — once per game" },
              { id: "audience", name: "Ask the Audience", meaning: "Chat votes on the answer — once per game" },
            ],
          },
        },
      ],
      controls,
    };
  },
};

// ---------------------------------------------------------------------------
// 3. Guess the Word — hidden-word letter board with progressive reveals
// ---------------------------------------------------------------------------
const guessTheWord: GameTemplate = {
  id: "guess-the-word",
  image: "/redesign/template-guess-the-word.webp",
  name: "Guess the Word",
  tagline: "Reveal letters until chat cracks the word",
  description:
    "A Wheel-of-Fortune-style letter board pre-loaded with the sample word STREAMER, a 20-wedge word wheel (money values, 2 Bankrupt, 3 Wild, Bonus, Lose a Turn, Free Play), and a 30-puzzle pool across 6 categories — mostly three-word phrases. Spin the wheel, call a consonant, reveal the letters — solve the puzzle to take the round's bank.",
  icon: "🔤",
  category: "Word Games",
  buildDraft: () => {
    const sampleWord = "STREAMER";
    const letters = sampleWord.split("");
    const areas = letters.map((letter, i) => ({
      id: `gw-letter-${i + 1}`,
      label: "_",
      x: 8 + i * 10.5,
      y: 35,
      width: 9,
      height: 22,
      controlId: "",
    }));
    // The word wheel, modeled on the real show's 24-wedge wheel:
    // money values, 2 Bankrupt (wipes the round's winnings, ends the
    // turn), 3 Wild (usable later to call an extra consonant), Bonus,
    // Lose a Turn, and Free Play. Spin it, call a consonant, earn the
    // wedge value for every place the letter appears. Vowels cost 200
    // and earn nothing; solving the word takes the round's bank.
    const wheelSegments = [
      "100", "Bankrupt", "200", "Wild", "300", "Bonus", "400", "500",
      "Wild", "600", "Bankrupt", "700", "Bonus", "800", "Wild", "900",
      "1000", "Lose a Turn", "500", "Free Play",
    ];
    // The word pool the host draws the next puzzle from: 6 categories,
    // 5 puzzles each — 95% phrases, not single words (Jessica,
    // 2026-12-13: three-word phrases are harder and more fun). The
    // board is rebuilt for the picked puzzle — one area per letter —
    // and the wheel stays the same. The sample word STREAMER is the
    // one single-word puzzle; every pool puzzle is a phrase.
    const wordPool: { category: string; words: string[] }[] = [
      { category: "Animals", words: ["GIANT PANDA BEAR", "GREAT WHITE SHARK", "MONARCH BUTTERFLY WINGS", "EMPEROR PENGUIN CHICK", "AFRICAN ELEPHANT HERD"] },
      { category: "Food", words: ["CHOCOLATE CHIP COOKIE", "PEANUT BUTTER SANDWICH", "MAC AND CHEESE", "BANANA CREAM PIE", "SWEET POTATO FRIES"] },
      { category: "Places", words: ["NEW YORK CITY", "GRAND CANYON PARK", "GOLDEN GATE BRIDGE", "YELLOWSTONE NATIONAL PARK", "EIFFEL TOWER PARIS"] },
      { category: "Movies", words: ["THE LION KING", "THE DARK KNIGHT", "BEAUTY AND BEAST", "THE JUNGLE BOOK", "PIRATES OF CARIBBEAN"] },
      { category: "Things", words: ["HOT AIR BALLOON", "MAGIC LANTERN SHOW", "ROCKET SHIP LAUNCH", "VINTAGE CAMERA LENS", "WOODEN PUZZLE PIECES"] },
      { category: "Sports", words: ["SUPER BOWL SUNDAY", "WORLD CUP FINAL", "HOME RUN DERBY", "PENALTY KICK GOAL", "GRAND SLAM TENNIS"] },
    ];
    return {
      name: "Guess the Word",
      description: "Hidden-word letter board with a spinning word wheel. Spin, call a consonant, reveal the letters. Sample word: STREAMER.",
      overlay: { title: "GUESS THE WORD", subtitle: "SHOUT YOUR GUESSES IN CHAT", showChat: true, showAlerts: true, showCharacter: false },
      gameTools: [
        {
          id: "gw-board", type: "blank-board", name: "Letter Board", enabled: true, inToolbox: true, inOverlayBuild: false,
          config: { placement: {x:2,y:8,width:58,height:48},
            title: "Mystery Word — 8 letters",
            category: "MYSTERY WORD",
            areas,
            sampleWord,
            // The puzzle pool lives on the board too, so the board can
            // advance to the next puzzle on its own (Next Puzzle).
            // poolIndex -1 = the sample word; 0 and up = pool puzzles.
            wordPool,
            poolIndex: -1,
            hint: "Spin the word wheel, call a consonant, and reveal every place that letter appears: set those board areas to the letter and update the word card to match. Bankrupt wipes the round's winnings, vowels cost 200, solving takes the bank.",
          },
        },
        {
          id: "gw-wheel", type: "wheel", name: "Word Wheel", enabled: true, inToolbox: true, inOverlayBuild: false,
          config: { placement: {x:63,y:8,width:35,height:52},
            title: "Word Wheel",
            segments: wheelSegments,
            // The Word Wheel IS the bright Wheel of Fortune wheel
            // (Jessica, 2026-12-13): bright wedges, big dark numbers,
            // a green centre. That is this template's explicit design,
            // so it carries an explicit 'classic' style — the hazard
            // default for style-less wheels never overrides it.
            wheelStyle: "classic",
          },
        },
        {
          id: "gw-pool", type: "card-list", name: "Word Pool", enabled: true, inToolbox: true, inOverlayBuild: false,
          config: {
            cards: wordPool.flatMap((group) => group.words.map((word, i) => ({
              id: `gw-word-${group.category.toLowerCase()}-${i + 1}`,
              text: `${group.category} — ${word}`,
              design: {},
            }))),
          },
        },
        {
          id: "gw-word", type: "blank-card", name: "Word Reveal Card", enabled: true, inToolbox: true, inOverlayBuild: false,
          config: { placement: {x:63,y:81,width:35,height:13},
            text: "_ _ _ _ _ _ _ _",
            sampleText: "_ _ _ _ _ _ _ _",
            hint: "Shows the current reveal state (e.g. S _ R E A _ E R). Update it every time a letter is revealed on the board, so the card and the board always show the same letters.",
          },
        },
        {
          id: "gw-scores", type: "scoreboard", name: "Word Scores", enabled: true, inToolbox: true, inOverlayBuild: false,
          config: { placement: {x:63,y:63,width:35,height:16},
            entries: [
              { id: "player-1", name: "Player 1", score: 0 },
              { id: "player-2", name: "Player 2", score: 0 },
              { id: "player-3", name: "Player 3", score: 0 },
              { id: "player-4", name: "Player 4", score: 0 },
            ],
          },
        },
      ],
      controls: [
        { id: "gw-board-show", label: "Show Letter Board", action: "tool.gw-board", detail: "Display the letter grid", toolIds: ["gw-board"] },
        { id: "gw-next", label: "Next Puzzle", action: "board.next.gw-board", detail: "Start the next puzzle from the pool — new category, new phrase", toolIds: ["gw-board"] },
        { id: "gw-spin", label: "Spin Word Wheel", action: "tool.gw-wheel", detail: "Spin the wheel, then call a consonant", toolIds: ["gw-wheel"] },
        { id: "gw-reveal", label: "Reveal Letters", action: "cards.blank.gw-word", detail: "Show the current letter state — update it first (e.g. S _ R E A _ E R)", toolIds: ["gw-word"] },
        { id: "gw-hide", label: "Hide Word Card", action: "cards.clear.gw-word", detail: "Hide the word card", toolIds: ["gw-word"] },
        { id: "gw-scores", label: "Show Scores", action: "cards.toggle.gw-scores", detail: "Show or hide the scoreboard", toolIds: ["gw-scores"] },
      ],
    };
  },
};
// ---------------------------------------------------------------------------
// 4. Word Association — prompt word with round-by-round associations
// ---------------------------------------------------------------------------
const wordAssociation: GameTemplate = {
  id: "word-association",
  image: "/redesign/template-word-association.webp",
  name: "Word Association",
  tagline: "One prompt word, endless connections",
  description:
    "Flash a prompt word, reveal its associations round by round, and score whoever matches the most. Ships with five ready rounds (OCEAN, FIRE, MUSIC, SPACE, JUNGLE) — swap in your own in seconds.",
  icon: "🧩",
  category: "Word Games",
  buildDraft: () => {
    const rounds = [
      { prompt: "OCEAN", associations: ["Wave", "Beach", "Blue", "Fish", "Tide"] },
      { prompt: "FIRE", associations: ["Flame", "Hot", "Smoke", "Campfire", "Alarm"] },
      { prompt: "MUSIC", associations: ["Song", "Dance", "Concert", "Guitar", "Rhythm"] },
      { prompt: "SPACE", associations: ["Stars", "Moon", "Rocket", "Alien", "Planet"] },
      { prompt: "JUNGLE", associations: ["Lion", "Trees", "Wild", "Vines", "Adventure"] },
    ];
    return {
      name: "Word Association",
      description: "Prompt-word association game with 5 sample rounds and live scoring.",
      overlay: { title: "WORD ASSOCIATION", subtitle: "MATCH THE ASSOCIATIONS · SCORE POINTS", showChat: true, showAlerts: true, showCharacter: false },
      gameTools: [
        {
          id: "wa-card", type: "blank-card", name: "Prompt Word Card", enabled: true, inToolbox: true, inOverlayBuild: false,
          config: { placement: {x:2,y:8,width:58,height:78},
            text: "OCEAN",
            sampleText: "OCEAN",
            sampleAssociations: rounds[0].associations,
            hint: "Type the prompt word in the card panel and press Show Prompt. Reveal associations one per round.",
          },
        },
        {
          id: "wa-rounds", type: "card-list", name: "Round Bank", enabled: true, inToolbox: true, inOverlayBuild: false,
          config: {
            cards: rounds.map((round, i) => ({
              id: `wa-round-${i + 1}`,
              text: `Round ${i + 1} — Prompt: ${round.prompt}\nAssociations: ${round.associations.join(", ")}`,
              design: {},
            })),
          },
        },
        {
          id: "wa-scores", type: "scoreboard", name: "Association Scores", enabled: true, inToolbox: true, inOverlayBuild: false,
          config: { placement: {x:63,y:8,width:35,height:30},
            entries: [
              { id: "player-1", name: "Player 1", score: 0 },
              { id: "player-2", name: "Player 2", score: 0 },
              { id: "player-3", name: "Player 3", score: 0 },
              { id: "player-4", name: "Player 4", score: 0 },
            ],
          },
        },
      ],
      controls: [
        { id: "wa-prompt", label: "Show Prompt Word", action: "cards.blank.wa-card", detail: "Display the prompt word — type it in the card panel first", toolIds: ["wa-card"] },
        { id: "wa-hide", label: "Hide Prompt", action: "cards.clear.wa-card", detail: "Hide the prompt word card", toolIds: ["wa-card"] },
        { id: "wa-scores", label: "Show Scores", action: "cards.toggle.wa-scores", detail: "Show or hide the scoreboard", toolIds: ["wa-scores"] },
      ],
    };
  },
};

// ---------------------------------------------------------------------------
// 5. Guess the Logo — zoomed logo stages, host reveals step by step
// ---------------------------------------------------------------------------
const guessTheLogo: GameTemplate = {
  id: "guess-the-logo",
  image: "/redesign/template-guess-the-logo.webp",
  name: "Guess the Logo",
  tagline: "Zoomed-in logos, big guesses",
  description:
    "Show a logo in extreme close-up, then zoom out in stages until chat names it. Five sample logo rounds with scripted reveal stages — upload your own logo images and crop tighter for harder rounds.",
  icon: "👁️",
  category: "Visual Guessing",
  buildDraft: () => {
    const rounds = [
      {
        answer: "A famous soft-drink logo",
        stages: [
          "Stage 1 — Extreme close-up: a curved ribbon of red against white.",
          "Stage 2 — Zoom out: white script lettering appears on the red ribbon.",
          "Stage 3 — Full reveal: the full wordmark on a red disc.",
        ],
      },
      {
        answer: "A famous fruit-tech logo",
        stages: [
          "Stage 1 — Extreme close-up: a smooth silver curve with a small bite-like notch.",
          "Stage 2 — Zoom out: the curve resolves into a bitten fruit silhouette.",
          "Stage 3 — Full reveal: the complete monochrome fruit logo.",
        ],
      },
      {
        answer: "A famous fast-food arches logo",
        stages: [
          "Stage 1 — Extreme close-up: a single golden arch curve on red.",
          "Stage 2 — Zoom out: a second arch appears — the iconic “M” takes shape.",
          "Stage 3 — Full reveal: the golden arches, full and centered.",
        ],
      },
      {
        answer: "A famous swoosh sportswear logo",
        stages: [
          "Stage 1 — Extreme close-up: a sharp black check-like flick.",
          "Stage 2 — Zoom out: the flick stretches into the full swoosh.",
          "Stage 3 — Full reveal: the swoosh with the brand name beneath.",
        ],
      },
      {
        answer: "A famous coffee-siren logo",
        stages: [
          "Stage 1 — Extreme close-up: green waves and a hint of a crown.",
          "Stage 2 — Zoom out: a twin-tailed figure emerges in the circle.",
          "Stage 3 — Full reveal: the full green siren emblem.",
        ],
      },
    ];
    return {
      name: "Guess the Logo",
      description: "Logo guessing with staged zoom reveals. 5 sample rounds with scripted stages.",
      overlay: { title: "GUESS THE LOGO", subtitle: "NAME THAT BRAND BEFORE THE FULL REVEAL", showChat: true, showAlerts: true, showCharacter: false },
      gameTools: [
        {
          id: "gl-card", type: "blank-card", name: "Logo Reveal Card", enabled: true, inToolbox: true, inOverlayBuild: false,
          config: { placement: {x:2,y:8,width:58,height:78},
            text: rounds[0].stages[0],
            sampleText: rounds[0].stages[0],
            hint: "Paste the current stage description (or upload your logo image as an overlay asset) then press Show Stage.",
          },
        },
        {
          id: "gl-rounds", type: "card-list", name: "Logo Rounds", enabled: true, inToolbox: true, inOverlayBuild: false,
          config: {
            cards: rounds.map((round, i) => ({
              id: `gl-round-${i + 1}`,
              text: `Round ${i + 1} — Answer: ${round.answer}\n${round.stages.join("\n")}`,
              design: {},
            })),
          },
        },
        {
          id: "gl-scores", type: "scoreboard", name: "Logo Scores", enabled: true, inToolbox: true, inOverlayBuild: false,
          config: { placement: {x:63,y:8,width:35,height:30},
            entries: [
              { id: "player-1", name: "Player 1", score: 0 },
              { id: "player-2", name: "Player 2", score: 0 },
              { id: "player-3", name: "Player 3", score: 0 },
              { id: "player-4", name: "Player 4", score: 0 },
            ],
          },
        },
      ],
      controls: [
        { id: "gl-stage", label: "Show Stage", action: "cards.blank.gl-card", detail: "Display the current zoom stage — paste the stage text in the card panel first", toolIds: ["gl-card"] },
        { id: "gl-hide", label: "Hide Logo Card", action: "cards.clear.gl-card", detail: "Hide the logo card between stages", toolIds: ["gl-card"] },
        { id: "gl-scores", label: "Show Scores", action: "cards.toggle.gl-scores", detail: "Show or hide the scoreboard", toolIds: ["gl-scores"] },
      ],
    };
  },
};
// ---------------------------------------------------------------------------
// 6. Picture Reveal — tile-cover image reveal, tiles come off one by one
// ---------------------------------------------------------------------------
const pictureReveal: GameTemplate = {
  id: "picture-reveal",
  image: "/redesign/template-picture-reveal.webp",
  name: "Picture Reveal",
  tagline: "Tiles come off, the picture comes out",
  description:
    "Cover an image with a 12-tile grid and remove tiles while chat guesses what it is. The host reveals tiles on their image and tracks progress live on the tile card.",
  icon: "🖼️",
  category: "Visual Guessing",
  buildDraft: () => {
    const tiles = Array.from({ length: 12 }, (_, i) => {
      const col = i % 4;
      const row = Math.floor(i / 4);
      return {
        id: `pr-tile-${i + 1}`,
        label: `Tile ${i + 1}`,
        x: 6 + col * 23,
        y: 12 + row * 28,
        width: 21,
        height: 26,
        controlId: "",
      };
    });
    return {
      name: "Picture Reveal",
      description: "Tile-cover image reveal with a 12-tile grid and live progress tracking.",
      overlay: { title: "PICTURE REVEAL", subtitle: "GUESS THE PICTURE BEFORE IT'S FULLY REVEALED", showChat: true, showAlerts: true, showCharacter: false },
      gameTools: [
        {
          id: "pr-board", type: "blank-board", name: "Reveal Grid", enabled: true, inToolbox: true, inOverlayBuild: false,
          config: { placement: {x:2,y:8,width:58,height:78},
            title: "Mystery Picture — 12 tiles",
            areas: tiles,
            hint: "Place your image behind this grid (overlay asset or board background). Remove or relabel tiles as you reveal them.",
          },
        },
        {
          id: "pr-tiles", type: "blank-card", name: "Tiles Removed", enabled: true, inToolbox: true, inOverlayBuild: false,
          config: { placement: {x:63,y:42,width:35,height:25},
            text: "Tiles removed: —",
            sampleText: "Tiles removed: —",
            hint: "Type the removed tile numbers (e.g. “Tiles removed: 3, 7, 11”) in the card panel, then press Update Tiles.",
          },
        },
        {
          id: "pr-scores", type: "scoreboard", name: "Reveal Scores", enabled: true, inToolbox: true, inOverlayBuild: false,
          config: { placement: {x:63,y:8,width:35,height:30},
            entries: [
              { id: "player-1", name: "Player 1", score: 0 },
              { id: "player-2", name: "Player 2", score: 0 },
              { id: "player-3", name: "Player 3", score: 0 },
              { id: "player-4", name: "Player 4", score: 0 },
            ],
          },
        },
      ],
      controls: [
        { id: "pr-grid", label: "Show Reveal Grid", action: "tool.pr-board", detail: "Display the 12-tile grid over your image", toolIds: ["pr-board"] },
        { id: "pr-update", label: "Update Tiles", action: "cards.blank.pr-tiles", detail: "Show removed tile numbers — type them in the card panel first", toolIds: ["pr-tiles"] },
        { id: "pr-hide", label: "Hide Tile Card", action: "cards.clear.pr-tiles", detail: "Hide the tile tracker", toolIds: ["pr-tiles"] },
        { id: "pr-scores", label: "Show Scores", action: "cards.toggle.pr-scores", detail: "Show or hide the scoreboard", toolIds: ["pr-scores"] },
      ],
    };
  },
};

// ---------------------------------------------------------------------------
// 9. Escape Room — puzzle-room framework with clues, locks, and a timer
// ---------------------------------------------------------------------------
const escapeRoom: GameTemplate = {
  id: "escape-room",
  image: "/redesign/template-escape-room.webp",
  name: "Create Your Own Escape Room",
  tagline: "Clues, locks, and a ticking clock",
  description:
    "A puzzle-room framework for the stream. Five ready-made puzzles with solutions and lock codes, an active-puzzle card with dramatic reveals, a combination-lock card, and a 60-minute countdown. Chat solves together — beat the clock.",
  icon: "🔐",
  category: "Puzzle & Adventure",
  buildDraft: () => {
    const puzzles = [
      {
        title: "The Riddle Painting",
        question: "PUZZLE 1 — The Riddle Painting: “I have keys but open no locks. I have space but no room. You can enter, but you can't go outside. What am I?”",
        answer: "A KEYBOARD — lock code: 7-3-9",
      },
      {
        title: "The Number Safe",
        question: "PUZZLE 2 — The Number Safe: “What comes once in a minute, twice in a moment, but never in a thousand years?”",
        answer: "The letter M — lock code: 1-3-1",
      },
      {
        title: "The Ancient Map",
        question: "PUZZLE 3 — The Ancient Map: “The more of me you take, the more you leave behind. What am I?”",
        answer: "FOOTSTEPS — lock code: 8-8-8",
      },
      {
        title: "The Locked Diary",
        question: "PUZZLE 4 — The Locked Diary: “I speak without a mouth and hear without ears. I have no body, but I come alive with wind. What am I?”",
        answer: "An ECHO — lock code: 4-1-4",
      },
      {
        title: "The Final Door",
        question: "PUZZLE 5 — The Final Door: “What has a head and a tail, but no body?”",
        answer: "A COIN — lock code: 5-0-5",
      },
    ];
    return {
      name: "Create Your Own Escape Room",
      description: "Puzzle-room framework: 5 sample puzzles with solutions and lock codes, 60-minute timer.",
      overlay: { title: "ESCAPE ROOM", subtitle: "SOLVE THE PUZZLES · BEAT THE CLOCK", showChat: true, showAlerts: true, showCharacter: false },
      gameTools: [
        {
          id: "er-clues", type: "card-list", name: "All Puzzle Cards", enabled: true, inToolbox: true, inOverlayBuild: false,
          config: {
            cards: puzzles.map((puzzle, i) => ({
              id: `er-puzzle-${i + 1}`,
              text: `${puzzle.question}\nSolution: ${puzzle.answer}`,
              design: {},
            })),
          },
        },
        {
          id: "er-pool", type: "trivia-list", name: "Puzzle Pool", enabled: true, inToolbox: false, inOverlayBuild: false,
          config: {
            questions: puzzles.map((puzzle) => ({ question: puzzle.question, answer: puzzle.answer, category: puzzle.title })),
          },
        },
        {
          id: "er-active", type: "question-card", name: "Active Puzzle", enabled: true, inToolbox: true, inOverlayBuild: false,
          config: { placement: {x:2,y:8,width:58,height:78}, poolId: "er-pool", ...cardSkin("#141021", "#b388ff") },
        },
        {
          id: "er-timer", type: "countdown", name: "Escape Timer", enabled: true, inToolbox: true, inOverlayBuild: false,
          config: { placement: {x:63,y:8,width:35,height:14}, seconds: 3600 },
        },
        {
          id: "er-lock", type: "blank-card", name: "Combination Lock", enabled: true, inToolbox: true, inOverlayBuild: false,
          config: { placement: {x:63,y:25,width:35,height:30},
            text: "LOCK 1: _ _ _",
            sampleText: "LOCK 1: _ _ _",
            hint: "Type the lock state (e.g. “LOCK 1: 7 _ 9”) in the card panel, then press Show Lock.",
          },
        },
        {
          id: "er-progress", type: "scoreboard", name: "Puzzles Solved", enabled: true, inToolbox: true, inOverlayBuild: false,
          config: { placement: {x:63,y:58,width:35,height:20}, entries: [{ id: "escape-team", name: "Escape Team", score: 0 }] },
        },
      ],
      controls: [
        { id: "er-show", label: "Show Active Puzzle", action: "cards.show.er-active", detail: "Draw an unsolved puzzle", toolIds: ["er-active"] },
        { id: "er-reveal", label: "Reveal Solution", action: "cards.reveal.er-active", detail: "Reveal the puzzle solution and lock code", toolIds: ["er-active"] },
        { id: "er-hide", label: "Hide Puzzle", action: "cards.clear.er-active", detail: "Hide the active puzzle", toolIds: ["er-active"] },
        { id: "er-lock-show", label: "Show Lock", action: "cards.blank.er-lock", detail: "Display the combination lock — type its state in the card panel first", toolIds: ["er-lock"] },
        { id: "er-lock-hide", label: "Hide Lock", action: "cards.clear.er-lock", detail: "Hide the combination lock", toolIds: ["er-lock"] },
        { id: "er-timer-show", label: "Show Timer", action: "timer.show.er-timer", detail: "Display the 60-minute timer without starting it", toolIds: ["er-timer"] },
        { id: "er-timer-toggle", label: "Start / Pause Timer", action: "timer.toggle.er-timer", detail: "Start the countdown — press again to pause", toolIds: ["er-timer"] },
        { id: "er-timer-hide", label: "Hide Timer", action: "timer.hide.er-timer", detail: "Hide the timer from the audience overlay", toolIds: ["er-timer"] },
        { id: "er-timer-reset", label: "Reset Timer", action: "timer.reset.er-timer", detail: "Restore 60 minutes and stop the countdown", toolIds: ["er-timer"] },
        { id: "er-progress", label: "Show Progress", action: "cards.toggle.er-progress", detail: "Show puzzles-solved progress", toolIds: ["er-progress"] },
      ],
    };
  },
};

// ---------------------------------------------------------------------------
// 10. City Crime Scene — restricted improv whodunnit (entitled accounts only)
// ---------------------------------------------------------------------------
const cityCrimeScene: GameTemplate = {
  id: "city-crime-scene",
  image: "/redesign/template-city-crime-scene.webp",
  name: "City Crime Scene",
  tagline: "Improv whodunnit mystery game — Law & Order style",
  description:
    "A reusable improv-style murder mystery game. The host builds a case with suspects, clues, and twists; detectives investigate, interrogate, and accuse. For entitled accounts only.",
  icon: "🔍",
  category: "Restricted",
  restricted: true,
  buildDraft: () => ({
    name: "City Crime Scene",
    description: "Improv whodunnit mystery game. Customize the case, suspects, and clues.",
    overlay: {
      title: "CITY CRIME SCENE",
      subtitle: "A MURDER MYSTERY",
      showChat: true,
      showAlerts: true,
      showCharacter: false,
    },
    gameTools: [
      {
        id: `city-crime-scene-${Date.now()}`,
        type: "city-crime-scene" as any,
        name: "City Crime Scene",
        enabled: true,
        inOverlayBuild: false,
        config: {},
      },
    ],
    controls: [],
  }),
};

// ---------------------------------------------------------------------------
// Registry
// ---------------------------------------------------------------------------
export const GAME_TEMPLATES: GameTemplate[] = [
  triviaNight,
  millionQuiz,
  guessTheWord,
  wordAssociation,
  guessTheLogo,
  pictureReveal,
  escapeRoom,
];

// City Crime Scene is NOT a template in the list (Jessica, 2026-12-12:
// "why is city crime scene in the build from a template list?"). It
// lives outside the gallery on purpose — its only way in is the
// "City Crime Scene" choice on the "HOW DO YOU WANT TO START?" popup
// (and a direct ?template=city-crime-scene link), which is why
// getGameTemplate still resolves it below. Do not add it back to
// GAME_TEMPLATES: the template list, the TemplateBrowser, and the
// template-picture counts all read that array, and none of them
// should ever show it again.
export function getGameTemplate(id: string): GameTemplate | undefined {
  return GAME_TEMPLATES.find((template) => template.id === id)
    ?? (id === cityCrimeScene.id ? cityCrimeScene : undefined);
}

// ---------------------------------------------------------------------------
// Instantiate a template's game into an EXISTING project (additive).
// Every tool and control id is remapped to a fresh UUID so a template can be
// added repeatedly without collisions, and every internal reference
// (control toolIds, action strings, chain refIds, config poolId/listId)
// is rewritten to the new ids. Returns undefined for unknown or
// unauthorized (restricted) templates.
//
// One Question Cards tool per project (owner ruling, 2026-11-12): the card
// factory refuses to mint a second question-card tool, and templates are
// held to the same rule here. When the caller reports the target project
// already has a question-card tool (opts.projectHasQuestionCardTool), the
// template's own question-card tool is skipped — along with every control
// that exists only to run it — while the rest of the template (its
// question pool, boards, scoreboards, other tools and their controls)
// applies exactly as usual. The skipped card tool's pool still lands, so
// the project's existing Question Cards can be pointed at it.
// ---------------------------------------------------------------------------
const TEMPLATE_CONFIG_ID_KEYS = ["poolId", "listId"] as const;

/** Does this control's action run one specific tool? Mirrors the action
 *  shapes lib/tool-removal.ts treats as tool-aimed (tool.<id>,
 *  cards.<verb>.<id>, timer.<op>.<id>, coin.cycle.<id>). */
function actionTargetsAnyTool(action: string | undefined, toolIds: Set<string>): boolean {
  if (!action || toolIds.size === 0) return false;
  if (action.startsWith("tool.")) return toolIds.has(action.slice(5));
  const match = /^(?:cards|timer)\.[a-z-]+\.(.+)$/.exec(action) || /^coin\.cycle\.(.+)$/.exec(action);
  return !!match && toolIds.has(match[1]);
}

/** Drop the skipped question-card tool(s) from an instantiated template:
 *  the tool itself, controls aimed at it or referencing only it, chain
 *  steps that ran it (or a dropped control), and Hide controls minted for
 *  dropped controls. Shared controls survive with the skipped id removed
 *  from their toolIds. */
function skipQuestionCardTools(
  gameTools: GameTool[],
  controls: ProjectEvent[]
): { gameTools: GameTool[]; controls: ProjectEvent[] } {
  const skippedIds = new Set(gameTools.filter(tool => tool.type === "question-card").map(tool => tool.id));
  if (skippedIds.size === 0) return { gameTools, controls };
  const keptTools = gameTools.filter(tool => !skippedIds.has(tool.id));
  const droppedControlIds = new Set<string>();
  let kept: ProjectEvent[] = [];
  for (const control of controls) {
    const ids = control.toolIds || [];
    const soleToolControl = ids.length > 0 && ids.every(id => skippedIds.has(id));
    if (soleToolControl || actionTargetsAnyTool(control.action, skippedIds)) {
      droppedControlIds.add(control.id);
      continue;
    }
    kept.push(ids.some(id => skippedIds.has(id)) ? { ...control, toolIds: ids.filter(id => !skippedIds.has(id)) } : control);
  }
  // Hide/Stop controls (action result.hide.<controlId>) exist only to
  // dismiss one specific control's result; when that control is skipped,
  // they are skipped too. Loop to a fixpoint, as in lib/tool-removal.ts.
  for (;;) {
    const before = kept.length;
    kept = kept.filter(control => {
      const hideTarget = /^result\.hide\.(.+)$/.exec(control.action || "")?.[1];
      if (hideTarget && droppedControlIds.has(hideTarget)) {
        droppedControlIds.add(control.id);
        return false;
      }
      return true;
    });
    if (kept.length === before) break;
  }
  // Surviving sequence controls keep their other steps; steps that ran
  // the skipped tool or a dropped control are dropped.
  const finalControls = kept.map(control => {
    if (!control.chain?.length) return control;
    const chain = control.chain.filter(step =>
      !(step.kind === "tool" && skippedIds.has(step.refId)) &&
      !(step.kind === "control" && droppedControlIds.has(step.refId)));
    return chain.length === control.chain.length ? control : { ...control, chain };
  });
  return { gameTools: keptTools, controls: finalControls };
}

export function instantiateTemplateTools(
  templateId: string,
  opts?: { ccssEntitled?: boolean; projectHasQuestionCardTool?: boolean }
): { gameTools: GameTool[]; controls: ProjectEvent[] } | undefined {
  const template = getGameTemplate(templateId);
  if (!template) return undefined;
  if (template.restricted && !opts?.ccssEntitled) return undefined;
  const draft = template.buildDraft();
  const idMap = new Map<string, string>();
  for (const tool of draft.gameTools) idMap.set(tool.id, crypto.randomUUID());
  const remapId = (id: string) => idMap.get(id) ?? id;
  const gameTools: GameTool[] = draft.gameTools.map((tool) => {
    const config: Record<string, unknown> = { ...tool.config };
    for (const key of TEMPLATE_CONFIG_ID_KEYS) {
      if (typeof config[key] === "string") config[key] = remapId(config[key] as string);
    }
    // A picked template files its tools in the library only (Jessica,
    // 2026-12-12): nothing it mints lands on the overlay or the
    // dashboard until the creator puts it there from the Library.
    return { ...tool, id: idMap.get(tool.id)!, inOverlayBuild: false, config: { ...config, templateId: template.id } };
  });
  // No pre-built dashboard controls either: the creator wires a tool
  // in Set the Stage when they choose to, never as a side effect of
  // picking a template. The question-card guard below still skips the
  // template's card tool when the project already has one.
  const controls: ProjectEvent[] = [];
  if (opts?.projectHasQuestionCardTool) return skipQuestionCardTools(gameTools, controls);
  return { gameTools, controls };
}
