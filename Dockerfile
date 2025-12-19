FROM python:3.11-slim

WORKDIR /app

# Install system dependencies required by pdfplumber/pdfminer (image extraction libs)
RUN apt-get update && apt-get install -y --no-install-recommends \
        gcc build-essential libxml2-dev libxslt1-dev libjpeg62-turbo-dev zlib1g-dev \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

CMD ["python", "app.py"]
