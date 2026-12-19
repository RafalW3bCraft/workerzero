# WorkerZero SDK for Python

Install using `pip install ./sdk/python` from the repository.

```python
import os
from workerzero import WorkerZero

wz = WorkerZero("http://127.0.0.1:3000", os.environ["WZ_AGENT_TOKEN"])
print(wz.execute("read_ticket", {"ticketId": "T-101"}))
```

Use `from workerzero import Guard` for the local function decorator. See [WorkerZero](https://github.com/yashraj-cloud/workerzero).
