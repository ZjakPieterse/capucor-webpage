// Sending renewals built from parts from the staff screen. Off until the code
// that reads them is live on the site AND in the retry runner (T9 in the
// pricing-model review pack): the runner picks up master at merge, the site
// only at deploy. Previewing works either way. Turn it on in its own small PR.
export const BUILT_RENEWAL_SENDING: boolean = false;
