// Published R3 exercise and layout inventory; generated from the audited source fixtures.
// Timing uses actual final R3 GLB release exception: F5 step 8 ends at 9.16s.
export type R3Hand = "right" | "left";
export type R3Time = {start:number;touch:number;full:number;still:number;release:number;returned:number;end:number};
export interface R3Step {
  n: number; node: string; finger: number; sound: string; solfege: string; time: R3Time;
  midi?: number; color?: string; thumb_under?: boolean; pc?: number; col?: number; row?: string; kind?: string;
}
export interface R3Lesson {
  clip: string; exercise_id: string; hand: R3Hand; name_ko: string; direction: string;
  duration_s: number; source: string; page: string; verified: string; steps: readonly R3Step[];
}
// exercises SHA-256: 5b867c154c4f7452a7745b8531f70b862367bd61209ec91584d252e246a196c8
// layout SHA-256: e979b00aac32d6e86634cd4e87185ad255b040e85ea7e60658a449f9393ca142
// fixture SHA-256: 3031353fac3b47156e1aff17c7a805356e23163574778a9096b961db893d17b7
export const r3Lessons: readonly R3Lesson[] = [
  { "clip": "Ex_C_position", "exercise_id": "C_position", "hand": "right", "name_ko": "C 포지션", "direction": "position", "duration_s": 7, "source": "Alfred Teach Yourself to Play Accordion", "page": "PDF 4쪽 / 교본 16쪽", "verified": "교본 5음 기본 배치", "steps": [
    {"n": 1, "node": "Key_C4", "finger": 1, "sound": "C4", "solfege": "도", "midi": 60, "color": "white", "thumb_under": false, "time": {"start": 1, "touch": 1.15, "full": 1.3, "still": 1.5, "release": 1.8, "returned": 1.95, "end": 2}},
    {"n": 2, "node": "Key_D4", "finger": 2, "sound": "D4", "solfege": "레", "midi": 62, "color": "white", "thumb_under": false, "time": {"start": 2, "touch": 2.15, "full": 2.3, "still": 2.5, "release": 2.8, "returned": 2.95, "end": 3}},
    {"n": 3, "node": "Key_E4", "finger": 3, "sound": "E4", "solfege": "미", "midi": 64, "color": "white", "thumb_under": false, "time": {"start": 3, "touch": 3.15, "full": 3.3, "still": 3.5, "release": 3.8, "returned": 3.95, "end": 4}},
    {"n": 4, "node": "Key_F4", "finger": 4, "sound": "F4", "solfege": "파", "midi": 65, "color": "white", "thumb_under": false, "time": {"start": 4, "touch": 4.15, "full": 4.3, "still": 4.5, "release": 4.8, "returned": 4.95, "end": 5}},
    {"n": 5, "node": "Key_G4", "finger": 5, "sound": "G4", "solfege": "솔", "midi": 67, "color": "white", "thumb_under": false, "time": {"start": 5, "touch": 5.15, "full": 5.3, "still": 5.5, "release": 5.8, "returned": 5.95, "end": 6}},
  ] },
  { "clip": "Ex_D_position", "exercise_id": "D_position", "hand": "right", "name_ko": "D 포지션", "direction": "position", "duration_s": 7, "source": "Alfred Teach Yourself to Play Accordion", "page": "PDF 5쪽 / 교본 24쪽", "verified": "교본 5음 기본 배치", "steps": [
    {"n": 1, "node": "Key_D4", "finger": 1, "sound": "D4", "solfege": "레", "midi": 62, "color": "white", "thumb_under": false, "time": {"start": 1, "touch": 1.15, "full": 1.3, "still": 1.5, "release": 1.8, "returned": 1.95, "end": 2}},
    {"n": 2, "node": "Key_E4", "finger": 2, "sound": "E4", "solfege": "미", "midi": 64, "color": "white", "thumb_under": false, "time": {"start": 2, "touch": 2.15, "full": 2.3, "still": 2.5, "release": 2.8, "returned": 2.95, "end": 3}},
    {"n": 3, "node": "Key_F4", "finger": 3, "sound": "F4", "solfege": "파", "midi": 65, "color": "white", "thumb_under": false, "time": {"start": 3, "touch": 3.15, "full": 3.3, "still": 3.5, "release": 3.8, "returned": 3.95, "end": 4}},
    {"n": 4, "node": "Key_G4", "finger": 4, "sound": "G4", "solfege": "솔", "midi": 67, "color": "white", "thumb_under": false, "time": {"start": 4, "touch": 4.15, "full": 4.3, "still": 4.5, "release": 4.8, "returned": 4.95, "end": 5}},
    {"n": 5, "node": "Key_A4", "finger": 5, "sound": "A4", "solfege": "라", "midi": 69, "color": "white", "thumb_under": false, "time": {"start": 5, "touch": 5.15, "full": 5.3, "still": 5.5, "release": 5.8, "returned": 5.95, "end": 6}},
  ] },
  { "clip": "Ex_C_major_1oct_ascending", "exercise_id": "C_major_1oct", "hand": "right", "name_ko": "다장조 1옥타브", "direction": "ascending", "duration_s": 10, "source": "LCME Accordion Grades Repertoire List", "page": "PDF 12쪽 / 인쇄 10쪽", "verified": "시험 기준에 번호 명시", "steps": [
    {"n": 1, "node": "Key_C4", "finger": 1, "sound": "C4", "solfege": "도", "midi": 60, "color": "white", "thumb_under": false, "time": {"start": 1, "touch": 1.15, "full": 1.3, "still": 1.5, "release": 1.8, "returned": 1.95, "end": 2}},
    {"n": 2, "node": "Key_D4", "finger": 2, "sound": "D4", "solfege": "레", "midi": 62, "color": "white", "thumb_under": false, "time": {"start": 2, "touch": 2.15, "full": 2.3, "still": 2.5, "release": 2.8, "returned": 2.95, "end": 3}},
    {"n": 3, "node": "Key_E4", "finger": 3, "sound": "E4", "solfege": "미", "midi": 64, "color": "white", "thumb_under": false, "time": {"start": 3, "touch": 3.15, "full": 3.3, "still": 3.5, "release": 3.8, "returned": 3.95, "end": 4}},
    {"n": 4, "node": "Key_F4", "finger": 1, "sound": "F4", "solfege": "파", "midi": 65, "color": "white", "thumb_under": true, "time": {"start": 4, "touch": 4.15, "full": 4.3, "still": 4.5, "release": 4.8, "returned": 4.95, "end": 5}},
    {"n": 5, "node": "Key_G4", "finger": 2, "sound": "G4", "solfege": "솔", "midi": 67, "color": "white", "thumb_under": false, "time": {"start": 5, "touch": 5.15, "full": 5.3, "still": 5.5, "release": 5.8, "returned": 5.95, "end": 6}},
    {"n": 6, "node": "Key_A4", "finger": 3, "sound": "A4", "solfege": "라", "midi": 69, "color": "white", "thumb_under": false, "time": {"start": 6, "touch": 6.15, "full": 6.3, "still": 6.5, "release": 6.8, "returned": 6.95, "end": 7}},
    {"n": 7, "node": "Key_B4", "finger": 4, "sound": "B4", "solfege": "시", "midi": 71, "color": "white", "thumb_under": false, "time": {"start": 7, "touch": 7.15, "full": 7.3, "still": 7.5, "release": 7.8, "returned": 7.95, "end": 8}},
    {"n": 8, "node": "Key_C5", "finger": 5, "sound": "C5", "solfege": "도", "midi": 72, "color": "white", "thumb_under": false, "time": {"start": 8, "touch": 8.15, "full": 8.3, "still": 8.5, "release": 8.8, "returned": 8.95, "end": 9}},
  ] },
  { "clip": "Ex_G_major_1oct_ascending", "exercise_id": "G_major_1oct", "hand": "right", "name_ko": "사장조 1옥타브", "direction": "ascending", "duration_s": 10, "source": "LCME Accordion Grades Repertoire List", "page": "PDF 14쪽 / 인쇄 12쪽", "verified": "시험 기준에 번호 명시", "steps": [
    {"n": 1, "node": "Key_G4", "finger": 1, "sound": "G4", "solfege": "솔", "midi": 67, "color": "white", "thumb_under": false, "time": {"start": 1, "touch": 1.15, "full": 1.3, "still": 1.5, "release": 1.8, "returned": 1.95, "end": 2}},
    {"n": 2, "node": "Key_A4", "finger": 2, "sound": "A4", "solfege": "라", "midi": 69, "color": "white", "thumb_under": false, "time": {"start": 2, "touch": 2.15, "full": 2.3, "still": 2.5, "release": 2.8, "returned": 2.95, "end": 3}},
    {"n": 3, "node": "Key_B4", "finger": 3, "sound": "B4", "solfege": "시", "midi": 71, "color": "white", "thumb_under": false, "time": {"start": 3, "touch": 3.15, "full": 3.3, "still": 3.5, "release": 3.8, "returned": 3.95, "end": 4}},
    {"n": 4, "node": "Key_C5", "finger": 1, "sound": "C5", "solfege": "도", "midi": 72, "color": "white", "thumb_under": true, "time": {"start": 4, "touch": 4.15, "full": 4.3, "still": 4.5, "release": 4.8, "returned": 4.95, "end": 5}},
    {"n": 5, "node": "Key_D5", "finger": 2, "sound": "D5", "solfege": "레", "midi": 74, "color": "white", "thumb_under": false, "time": {"start": 5, "touch": 5.15, "full": 5.3, "still": 5.5, "release": 5.8, "returned": 5.95, "end": 6}},
    {"n": 6, "node": "Key_E5", "finger": 3, "sound": "E5", "solfege": "미", "midi": 76, "color": "white", "thumb_under": false, "time": {"start": 6, "touch": 6.15, "full": 6.3, "still": 6.5, "release": 6.8, "returned": 6.95, "end": 7}},
    {"n": 7, "node": "Key_Fs5", "finger": 4, "sound": "F#5", "solfege": "파♯", "midi": 78, "color": "black", "thumb_under": false, "time": {"start": 7, "touch": 7.15, "full": 7.3, "still": 7.5, "release": 7.8, "returned": 7.95, "end": 8}},
    {"n": 8, "node": "Key_G5", "finger": 5, "sound": "G5", "solfege": "솔", "midi": 79, "color": "white", "thumb_under": false, "time": {"start": 8, "touch": 8.15, "full": 8.3, "still": 8.5, "release": 8.8, "returned": 8.95, "end": 9}},
  ] },
  { "clip": "Ex_F_major_1oct_ascending", "exercise_id": "F_major_1oct", "hand": "right", "name_ko": "바장조 1옥타브", "direction": "ascending", "duration_s": 10, "source": "LCME Accordion Grades Repertoire List", "page": "PDF 14쪽 / 인쇄 12쪽", "verified": "시험 기준에 번호 명시", "steps": [
    {"n": 1, "node": "Key_F4", "finger": 1, "sound": "F4", "solfege": "파", "midi": 65, "color": "white", "thumb_under": false, "time": {"start": 1, "touch": 1.15, "full": 1.3, "still": 1.5, "release": 1.8, "returned": 1.95, "end": 2}},
    {"n": 2, "node": "Key_G4", "finger": 2, "sound": "G4", "solfege": "솔", "midi": 67, "color": "white", "thumb_under": false, "time": {"start": 2, "touch": 2.15, "full": 2.3, "still": 2.5, "release": 2.8, "returned": 2.95, "end": 3}},
    {"n": 3, "node": "Key_A4", "finger": 3, "sound": "A4", "solfege": "라", "midi": 69, "color": "white", "thumb_under": false, "time": {"start": 3, "touch": 3.15, "full": 3.3, "still": 3.5, "release": 3.8, "returned": 3.95, "end": 4}},
    {"n": 4, "node": "Key_As4", "finger": 4, "sound": "Bb4", "solfege": "시♭", "midi": 70, "color": "black", "thumb_under": false, "time": {"start": 4, "touch": 4.15, "full": 4.3, "still": 4.5, "release": 4.8, "returned": 4.95, "end": 5}},
    {"n": 5, "node": "Key_C5", "finger": 1, "sound": "C5", "solfege": "도", "midi": 72, "color": "white", "thumb_under": true, "time": {"start": 5, "touch": 5.15, "full": 5.3, "still": 5.5, "release": 5.8, "returned": 5.95, "end": 6}},
    {"n": 6, "node": "Key_D5", "finger": 2, "sound": "D5", "solfege": "레", "midi": 74, "color": "white", "thumb_under": false, "time": {"start": 6, "touch": 6.15, "full": 6.3, "still": 6.5, "release": 6.8, "returned": 6.95, "end": 7}},
    {"n": 7, "node": "Key_E5", "finger": 3, "sound": "E5", "solfege": "미", "midi": 76, "color": "white", "thumb_under": false, "time": {"start": 7, "touch": 7.15, "full": 7.3, "still": 7.5, "release": 7.8, "returned": 7.95, "end": 8}},
    {"n": 8, "node": "Key_F5", "finger": 4, "sound": "F5", "solfege": "파", "midi": 77, "color": "white", "thumb_under": false, "time": {"start": 8, "touch": 8.15, "full": 8.3, "still": 8.5, "release": 8.8, "returned": 8.95, "end": 9.16}},
  ] },
  { "clip": "Ex_LH_C_bass_chord", "exercise_id": "LH_C_bass_chord", "hand": "left", "name_ko": "C 베이스와 장화음", "direction": "pattern", "duration_s": 4, "source": "Holzschuh, Das Spiel mit der linken Hand (공개 샘플)", "page": "교본 12쪽 / PDF 1쪽", "verified": "교본에 번호 명시 (연습 8b·9a, Bontempi 교본 PDF 4쪽도 같은 번호)", "steps": [
    {"n": 1, "node": "Btn_FB_c00", "finger": 4, "sound": "C", "solfege": "도", "pc": 0, "col": 0, "row": "FB", "kind": "bass", "time": {"start": 1, "touch": 1.15, "full": 1.3, "still": 1.5, "release": 1.8, "returned": 1.95, "end": 2}},
    {"n": 2, "node": "Btn_MAJ_c00", "finger": 3, "sound": "CM", "solfege": "도 장화음", "pc": 0, "col": 0, "row": "MAJ", "kind": "major", "time": {"start": 2, "touch": 2.15, "full": 2.3, "still": 2.5, "release": 2.8, "returned": 2.95, "end": 3}},
  ] },
  { "clip": "Ex_LH_G_bass_chord", "exercise_id": "LH_G_bass_chord", "hand": "left", "name_ko": "G 베이스와 장화음", "direction": "pattern", "duration_s": 4, "source": "Holzschuh, Das Spiel mit der linken Hand (공개 샘플)", "page": "교본 12쪽 / PDF 1쪽", "verified": "교본에 번호 명시 (연습 9b)", "steps": [
    {"n": 1, "node": "Btn_FB_p01", "finger": 4, "sound": "G", "solfege": "솔", "pc": 7, "col": 1, "row": "FB", "kind": "bass", "time": {"start": 1, "touch": 1.15, "full": 1.3, "still": 1.5, "release": 1.8, "returned": 1.95, "end": 2}},
    {"n": 2, "node": "Btn_MAJ_p01", "finger": 3, "sound": "GM", "solfege": "솔 장화음", "pc": 7, "col": 1, "row": "MAJ", "kind": "major", "time": {"start": 2, "touch": 2.15, "full": 2.3, "still": 2.5, "release": 2.8, "returned": 2.95, "end": 3}},
  ] },
  { "clip": "Ex_LH_F_bass_chord", "exercise_id": "LH_F_bass_chord", "hand": "left", "name_ko": "F 베이스와 장화음", "direction": "pattern", "duration_s": 4, "source": "Holzschuh, Das Spiel mit der linken Hand (공개 샘플)", "page": "교본 12쪽 / PDF 1쪽", "verified": "교본에 번호 명시 (연습 10)", "steps": [
    {"n": 1, "node": "Btn_FB_m01", "finger": 4, "sound": "F", "solfege": "파", "pc": 5, "col": -1, "row": "FB", "kind": "bass", "time": {"start": 1, "touch": 1.15, "full": 1.3, "still": 1.5, "release": 1.8, "returned": 1.95, "end": 2}},
    {"n": 2, "node": "Btn_MAJ_m01", "finger": 3, "sound": "FM", "solfege": "파 장화음", "pc": 5, "col": -1, "row": "MAJ", "kind": "major", "time": {"start": 2, "touch": 2.15, "full": 2.3, "still": 2.5, "release": 2.8, "returned": 2.95, "end": 3}},
  ] },
  { "clip": "Ex_LH_alt_bass_C_major", "exercise_id": "LH_alt_bass_C_major", "hand": "left", "name_ko": "교대 베이스(장화음)", "direction": "pattern", "duration_s": 6, "source": "Purzelbaum, Die moderne Akkordeonschule Band 3 (공개 샘플)", "page": "교본 8쪽 / PDF 4쪽", "verified": "교본에 번호 명시 (Palmer-Hughes 2권 교본 8쪽의 둘째 표기와 같음)", "steps": [
    {"n": 1, "node": "Btn_FB_c00", "finger": 4, "sound": "C", "solfege": "도", "pc": 0, "col": 0, "row": "FB", "kind": "bass", "time": {"start": 1, "touch": 1.15, "full": 1.3, "still": 1.5, "release": 1.8, "returned": 1.95, "end": 2}},
    {"n": 2, "node": "Btn_MAJ_c00", "finger": 3, "sound": "CM", "solfege": "도 장화음", "pc": 0, "col": 0, "row": "MAJ", "kind": "major", "time": {"start": 2, "touch": 2.15, "full": 2.3, "still": 2.5, "release": 2.8, "returned": 2.95, "end": 3}},
    {"n": 3, "node": "Btn_FB_p01", "finger": 2, "sound": "G", "solfege": "솔", "pc": 7, "col": 1, "row": "FB", "kind": "bass", "time": {"start": 3, "touch": 3.15, "full": 3.3, "still": 3.5, "release": 3.8, "returned": 3.95, "end": 4}},
    {"n": 4, "node": "Btn_MAJ_c00", "finger": 3, "sound": "CM", "solfege": "도 장화음", "pc": 0, "col": 0, "row": "MAJ", "kind": "major", "time": {"start": 4, "touch": 4.15, "full": 4.3, "still": 4.5, "release": 4.8, "returned": 4.95, "end": 5}},
  ] },
  { "clip": "Ex_LH_alt_bass_G7", "exercise_id": "LH_alt_bass_G7", "hand": "left", "name_ko": "교대 베이스(7화음)", "direction": "pattern", "duration_s": 6, "source": "Purzelbaum, Die moderne Akkordeonschule Band 3 (공개 샘플)", "page": "교본 8쪽 / PDF 4쪽", "verified": "교본에 번호 명시", "steps": [
    {"n": 1, "node": "Btn_FB_p01", "finger": 4, "sound": "G", "solfege": "솔", "pc": 7, "col": 1, "row": "FB", "kind": "bass", "time": {"start": 1, "touch": 1.15, "full": 1.3, "still": 1.5, "release": 1.8, "returned": 1.95, "end": 2}},
    {"n": 2, "node": "Btn_SEV_p01", "finger": 2, "sound": "G7", "solfege": "솔 7화음", "pc": 7, "col": 1, "row": "SEV", "kind": "dominant7", "time": {"start": 2, "touch": 2.15, "full": 2.3, "still": 2.5, "release": 2.8, "returned": 2.95, "end": 3}},
    {"n": 3, "node": "Btn_FB_p02", "finger": 3, "sound": "D", "solfege": "레", "pc": 2, "col": 2, "row": "FB", "kind": "bass", "time": {"start": 3, "touch": 3.15, "full": 3.3, "still": 3.5, "release": 3.8, "returned": 3.95, "end": 4}},
    {"n": 4, "node": "Btn_SEV_p01", "finger": 2, "sound": "G7", "solfege": "솔 7화음", "pc": 7, "col": 1, "row": "SEV", "kind": "dominant7", "time": {"start": 4, "touch": 4.15, "full": 4.3, "still": 4.5, "release": 4.8, "returned": 4.95, "end": 5}},
  ] },
  { "clip": "Ex_LH_alt_bass_Dm", "exercise_id": "LH_alt_bass_Dm", "hand": "left", "name_ko": "교대 베이스(단화음)", "direction": "pattern", "duration_s": 6, "source": "Purzelbaum, Die moderne Akkordeonschule Band 3 (공개 샘플)", "page": "교본 8쪽 / PDF 4쪽", "verified": "교본에 번호 명시", "steps": [
    {"n": 1, "node": "Btn_FB_p02", "finger": 4, "sound": "D", "solfege": "레", "pc": 2, "col": 2, "row": "FB", "kind": "bass", "time": {"start": 1, "touch": 1.15, "full": 1.3, "still": 1.5, "release": 1.8, "returned": 1.95, "end": 2}},
    {"n": 2, "node": "Btn_MIN_p02", "finger": 2, "sound": "Dm", "solfege": "레 단화음", "pc": 2, "col": 2, "row": "MIN", "kind": "minor", "time": {"start": 2, "touch": 2.15, "full": 2.3, "still": 2.5, "release": 2.8, "returned": 2.95, "end": 3}},
    {"n": 3, "node": "Btn_FB_p03", "finger": 3, "sound": "A", "solfege": "라", "pc": 9, "col": 3, "row": "FB", "kind": "bass", "time": {"start": 3, "touch": 3.15, "full": 3.3, "still": 3.5, "release": 3.8, "returned": 3.95, "end": 4}},
    {"n": 4, "node": "Btn_MIN_p02", "finger": 2, "sound": "Dm", "solfege": "레 단화음", "pc": 2, "col": 2, "row": "MIN", "kind": "minor", "time": {"start": 4, "touch": 4.15, "full": 4.3, "still": 4.5, "release": 4.8, "returned": 4.95, "end": 5}},
  ] },
  { "clip": "Ex_LH_C_major_bass_scale_ascending", "exercise_id": "LH_C_major_bass_scale", "hand": "left", "name_ko": "다장조 베이스 음계", "direction": "ascending", "duration_s": 10, "source": "Holzschuh, Technical Basics: Die Dur-Tonleiter im Bass", "page": "교본 28쪽 / PDF 1쪽", "verified": "교본에 번호 명시 (밑줄 번호 = 카운터베이스 줄)", "steps": [
    {"n": 1, "node": "Btn_FB_c00", "finger": 4, "sound": "C", "solfege": "도", "pc": 0, "col": 0, "row": "FB", "kind": "bass", "time": {"start": 1, "touch": 1.15, "full": 1.3, "still": 1.5, "release": 1.8, "returned": 1.95, "end": 2}},
    {"n": 2, "node": "Btn_FB_p02", "finger": 2, "sound": "D", "solfege": "레", "pc": 2, "col": 2, "row": "FB", "kind": "bass", "time": {"start": 2, "touch": 2.15, "full": 2.3, "still": 2.5, "release": 2.8, "returned": 2.95, "end": 3}},
    {"n": 3, "node": "Btn_CB_c00", "finger": 4, "sound": "E", "solfege": "미", "pc": 4, "col": 0, "row": "CB", "kind": "bass", "time": {"start": 3, "touch": 3.15, "full": 3.3, "still": 3.5, "release": 3.8, "returned": 3.95, "end": 4}},
    {"n": 4, "node": "Btn_FB_m01", "finger": 5, "sound": "F", "solfege": "파", "pc": 5, "col": -1, "row": "FB", "kind": "bass", "time": {"start": 4, "touch": 4.15, "full": 4.3, "still": 4.5, "release": 4.8, "returned": 4.95, "end": 5}},
    {"n": 5, "node": "Btn_FB_p01", "finger": 3, "sound": "G", "solfege": "솔", "pc": 7, "col": 1, "row": "FB", "kind": "bass", "time": {"start": 5, "touch": 5.15, "full": 5.3, "still": 5.5, "release": 5.8, "returned": 5.95, "end": 6}},
    {"n": 6, "node": "Btn_CB_m01", "finger": 5, "sound": "A", "solfege": "라", "pc": 9, "col": -1, "row": "CB", "kind": "bass", "time": {"start": 6, "touch": 6.15, "full": 6.3, "still": 6.5, "release": 6.8, "returned": 6.95, "end": 7}},
    {"n": 7, "node": "Btn_CB_p01", "finger": 3, "sound": "B", "solfege": "시", "pc": 11, "col": 1, "row": "CB", "kind": "bass", "time": {"start": 7, "touch": 7.15, "full": 7.3, "still": 7.5, "release": 7.8, "returned": 7.95, "end": 8}},
    {"n": 8, "node": "Btn_FB_c00", "finger": 4, "sound": "C", "solfege": "도", "pc": 0, "col": 0, "row": "FB", "kind": "bass", "time": {"start": 8, "touch": 8.15, "full": 8.3, "still": 8.5, "release": 8.8, "returned": 8.95, "end": 9}},
  ] },
  { "clip": "Ex_LH_C_major_bass_scale_descending", "exercise_id": "LH_C_major_bass_scale", "hand": "left", "name_ko": "다장조 베이스 음계", "direction": "descending", "duration_s": 10, "source": "Holzschuh, Technical Basics: Die Dur-Tonleiter im Bass", "page": "교본 28쪽 / PDF 1쪽", "verified": "교본에 번호 명시 (하행도 원문에 명시)", "steps": [
    {"n": 1, "node": "Btn_FB_c00", "finger": 4, "sound": "C", "solfege": "도", "pc": 0, "col": 0, "row": "FB", "kind": "bass", "time": {"start": 1, "touch": 1.15, "full": 1.3, "still": 1.5, "release": 1.8, "returned": 1.95, "end": 2}},
    {"n": 2, "node": "Btn_CB_p01", "finger": 3, "sound": "B", "solfege": "시", "pc": 11, "col": 1, "row": "CB", "kind": "bass", "time": {"start": 2, "touch": 2.15, "full": 2.3, "still": 2.5, "release": 2.8, "returned": 2.95, "end": 3}},
    {"n": 3, "node": "Btn_CB_m01", "finger": 5, "sound": "A", "solfege": "라", "pc": 9, "col": -1, "row": "CB", "kind": "bass", "time": {"start": 3, "touch": 3.15, "full": 3.3, "still": 3.5, "release": 3.8, "returned": 3.95, "end": 4}},
    {"n": 4, "node": "Btn_FB_p01", "finger": 3, "sound": "G", "solfege": "솔", "pc": 7, "col": 1, "row": "FB", "kind": "bass", "time": {"start": 4, "touch": 4.15, "full": 4.3, "still": 4.5, "release": 4.8, "returned": 4.95, "end": 5}},
    {"n": 5, "node": "Btn_FB_m01", "finger": 5, "sound": "F", "solfege": "파", "pc": 5, "col": -1, "row": "FB", "kind": "bass", "time": {"start": 5, "touch": 5.15, "full": 5.3, "still": 5.5, "release": 5.8, "returned": 5.95, "end": 6}},
    {"n": 6, "node": "Btn_CB_c00", "finger": 4, "sound": "E", "solfege": "미", "pc": 4, "col": 0, "row": "CB", "kind": "bass", "time": {"start": 6, "touch": 6.15, "full": 6.3, "still": 6.5, "release": 6.8, "returned": 6.95, "end": 7}},
    {"n": 7, "node": "Btn_FB_p02", "finger": 2, "sound": "D", "solfege": "레", "pc": 2, "col": 2, "row": "FB", "kind": "bass", "time": {"start": 7, "touch": 7.15, "full": 7.3, "still": 7.5, "release": 7.8, "returned": 7.95, "end": 8}},
    {"n": 8, "node": "Btn_FB_c00", "finger": 4, "sound": "C", "solfege": "도", "pc": 0, "col": 0, "row": "FB", "kind": "bass", "time": {"start": 8, "touch": 8.15, "full": 8.3, "still": 8.5, "release": 8.8, "returned": 8.95, "end": 9}},
  ] },
];
