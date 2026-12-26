/** Names of the messages between window and main process. */
export const channels = {
  getProfile: 'profile:get',
  newRoomName: 'room:new-name',
  chooseVideo: 'video:choose',
  useVideo: 'video:use',
  takeSeat: 'room:sit',
  press: 'room:press',
  startWithout: 'room:start-without',
  startOver: 'room:start-over',
  leave: 'room:leave',
  retry: 'room:retry',
  dismiss: 'room:dismiss',
  copyInvite: 'room:copy-invite',
  openLogFolder: 'log:open',
  getState: 'state:get',
  state: 'state:changed',
} as const
