import { describe, expect, it } from "vitest";
import { Course } from "@carmia/schema";
import { coursePictures, needsAlt, validateCourse } from "./index";

const pic = (n: string, extra = {}) => ({ src: `/${n}.jpg`, ...extra });
const course = Course.parse({
  id: "c",
  title: "Safety",
  cover: { image: pic("cover") },
  lessons: [
    {
      id: "l1",
      title: "Basics",
      blocks: [
        { id: "g", type: "gallery", content: { items: [{ id: "1", image: pic("a", { alt: "A helmet" }), caption: "Helmet" }, { id: "2", image: pic("b"), caption: "<strong>Gloves</strong>" }] } },
        { id: "i", type: "image", content: { image: pic("c", { decorative: true }) } },
      ],
    },
    { id: "l2", title: "Quiz", type: "quiz", quiz: { questions: [{ id: "q", kind: "single", question: "<p>Which <em>sign</em>?</p>", image: pic("d"), choices: [{ id: "1", text: "<p>a</p>", correct: true }, { id: "2", text: "<p>b</p>" }] }] } },
  ],
  banks: [{ id: "b1", title: "Extra", questions: [{ id: "q2", kind: "matching", question: "<p>Match</p>", pairs: [{ id: "1", prompt: "Hat", image: pic("e"), match: "Head" }, { id: "2", prompt: "Boot", match: "Foot" }] }] }],
});

describe("coursePictures", () => {
  it("finds every picture in course order: cover, blocks, quiz questions and banks", () => {
    expect(coursePictures(course).map((p) => [p.src, p.lesson, p.place, p.near, p.path])).toEqual([
      ["/cover.jpg", "Cover", "Cover image", "Safety", "cover.image"],
      ["/a.jpg", "Basics", "Gallery, 1", "Helmet", "content.items.0.image"],
      ["/b.jpg", "Basics", "Gallery, 2", "Gloves", "content.items.1.image"],
      ["/c.jpg", "Basics", "Image", "", "content.image"],
      ["/d.jpg", "Quiz", "Question 1", "Which sign?", "quiz.questions.0.image"],
      ["/e.jpg", "Extra", "Question bank, question 1", "Hat", "questions.0.pairs.0.image"],
    ]);
  });
  it("the checker reports each one that needs alt text, where it is", () => {
    expect(coursePictures(course).filter(needsAlt).map((p) => p.src)).toEqual(["/cover.jpg", "/b.jpg", "/d.jpg", "/e.jpg"]);
    const alts = validateCourse(course).issues.filter((i) => i.code === "alt-missing");
    expect(alts.map((i) => [i.lessonId, i.blockId, i.path])).toEqual([[undefined, undefined, "cover.image"], ["l1", "g", "content.items.1.image"], ["l2", undefined, "quiz.questions.0.image"], [undefined, undefined, "questions.0.pairs.0.image"]]);
  });
});
