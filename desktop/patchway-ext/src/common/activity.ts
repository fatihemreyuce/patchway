/** Tuşa basıldıktan bu kadar sonra gelen çıktı yazının yankısıdır. */
const ECHO = 700;
/** Bu kadar sessizlik çalışmanın durduğu sayılır. */
const QUIET = 4000;
/** "Çalışıyor" demek için çıktının sürmesi gereken en az süre. */
const SHOW = 1500;
/** Durunca haber vermeye değecek en kısa çalışma. */
const WORK = 8000;

/**
 * Terminal çıktısından ajanın çalışıp durduğunu tahmin eder. Ajanın niyetini bilmez; yalnızca
 * çıktının akıp kesildiğine bakar. Zamanlar milisaniyedir.
 */
export class Activity {

    protected input = -Infinity;
    protected start = 0;
    protected last: number | undefined;
    protected reported = false;

    typed(now: number): void {
        this.input = now;
    }

    output(now: number): void {
        if (now - this.input < ECHO) {
            return;
        }
        if (this.last === undefined || now - this.last > QUIET) {
            this.start = now;
            this.reported = false;
        }
        this.last = now;
    }

    busy(now: number): boolean {
        return this.last !== undefined && now - this.last < QUIET && this.last - this.start >= SHOW;
    }

    /** Uzun bir çalışma durduğunda bir kez `true` döner. */
    finished(now: number): boolean {
        if (this.reported || this.last === undefined || now - this.last < QUIET || this.last - this.start < WORK) {
            return false;
        }
        this.reported = true;
        return true;
    }
}
