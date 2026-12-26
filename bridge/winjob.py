"""Windows only: programs that end together."""


def end_together():
    """Whatever this process starts ends with it, even if it crashes or is killed. Without this, an mpv whose
    bridge crashed would keep running, no longer in sync, and nothing could find it any more."""
    import win32api
    import win32job
    job = win32job.CreateJobObject(None, "")
    info = win32job.QueryInformationJobObject(job, win32job.JobObjectExtendedLimitInformation)
    info["BasicLimitInformation"]["LimitFlags"] |= win32job.JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
    win32job.SetInformationJobObject(job, win32job.JobObjectExtendedLimitInformation, info)
    win32job.AssignProcessToJobObject(job, win32api.GetCurrentProcess())
    job.Detach()    # Python must not close it: that would end this process too, before it reports its result.
                    # Windows closes it once this process is really gone.
