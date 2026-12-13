import { Dumbbell, Heart, Apple, LucideIcon } from "lucide-react";

export interface Discipline {
  id: string;
  title: string;
  description: string;
  image: string;
  icon: LucideIcon;
}

export const disciplines: Discipline[] = [
  {
    id: "kickboxing",
    title: "Muay Thai / Kickboxen",
    description:
      "Klassisches Thaiboxen / Kickboxen mit Fokus auf Technik-, Konditions- und Krafttraining.",
    image: "/service-competition.jpg",
    icon: Dumbbell,
  },
  {
    id: "luta-livre",
    title: "Bodenkampf",
    description:
      "Brasilianisches Submission Wrestling mit Wurzeln im Judo mit Hebel- und Würgetechniken.",
    image: "/service-nutrition.png",
    icon: Apple,
  },
  {
    id: "mma",
    title: "MMA",
    description:
      "Mixed Martial Arts als Ganzkörpertraining: Kraft, Taktik und technische Vielfalt.",
    image: "/service-personal.jpg",
    icon: Heart,
  },
];
