import { registerLabels } from "./labels.ts";

/** The Training Deck player and presenter view. See labels.ts for the message format. */
export const DECK_LABELS = {
  deckSlideOf: "Slide {n} of {total}",
  deckSlide: "Slide",
  deckPrevious: "Previous slide",
  deckNext: "Next slide",
  deckAllSlides: "All slides",
  deckCloseSlides: "Close the slide list",
  deckPresenter: "Presenter view",
  deckPresenterBlocked: "Your browser blocked the presenter window. Allow pop-ups for this page, then try again.",
  deckFullscreen: "Full screen",
  deckExitFullscreen: "Exit full screen",
  deckNotes: "Speaker notes",
  deckNoNotes: "No notes for this slide.",
  deckNextUp: "Next slide",
  deckEnd: "End of the deck",
  deckElapsed: "Elapsed time",
  deckStartTimer: "Start timer",
  deckPauseTimer: "Pause timer",
  deckResetTimer: "Reset timer",
  deckClock: "Time now",
  deckSmallerNotes: "Smaller notes text",
  deckLargerNotes: "Larger notes text",
  deckDone: "That's the end of the deck.",
  deckBackToStart: "Back to the first slide",
} as const;

registerLabels(DECK_LABELS);
