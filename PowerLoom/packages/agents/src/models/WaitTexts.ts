// What a DevHub tool says when its wait ends: the operation worked, it still goes on, it failed and the stack still
// runs, or the stack is gone.
export interface WaitTexts {
  done: string;
  waiting: string;
  failed: string;
  lost: string;
}
